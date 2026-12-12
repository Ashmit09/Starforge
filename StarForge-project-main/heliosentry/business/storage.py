"""An isolated, lazily migrated SQLite store with immutable profile revisions."""
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import unicodedata
from uuid import uuid4

DATABASE = Path(__file__).resolve().parents[2] / "data" / "business.sqlite"
SCHEMA_VERSION = 4


class MissingOrganization(Exception):
    pass


class MissingAssessment(Exception):
    pass


class MissingReport(Exception):
    pass


class InvalidProfile(Exception):
    pass


class Conflict(Exception):
    pass


def _migrate(db):
    # Run inside BEGIN IMMEDIATE so competing first requests serialize.
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version == 0:
        db.execute("""CREATE TABLE organizations (
            organization_id TEXT PRIMARY KEY NOT NULL,
            profile_id TEXT UNIQUE NOT NULL,
            owner_hash TEXT NOT NULL,
            name_key TEXT NOT NULL,
            current_revision INTEGER NOT NULL CHECK(current_revision >= 1),
            created_at TEXT NOT NULL,
            UNIQUE(owner_hash, name_key)
        )""")
        db.execute("""CREATE TABLE profile_revisions (
            organization_id TEXT NOT NULL REFERENCES organizations(organization_id),
            revision INTEGER NOT NULL CHECK(revision >= 1),
            updated_at TEXT NOT NULL,
            payload TEXT NOT NULL,
            PRIMARY KEY (organization_id, revision)
        )""")
        version = 1
    if version == 1:
        db.execute("""CREATE TABLE assessments (
            assessment_id TEXT PRIMARY KEY NOT NULL,
            organization_id TEXT NOT NULL,
            profile_revision INTEGER NOT NULL,
            assessed_at TEXT NOT NULL,
            prediction_reference TEXT NOT NULL,
            payload TEXT NOT NULL,
            FOREIGN KEY(organization_id, profile_revision)
                REFERENCES profile_revisions(organization_id, revision)
        )""")
        db.execute("CREATE INDEX assessments_latest ON assessments(organization_id, assessed_at DESC)")
        version = 2
    if version == 2:
        # Organization and prediction are fixed by the assessment FK. Keep
        # report revisions independent from mutable organization profiles.
        db.execute("""CREATE TABLE reports (
            report_id TEXT PRIMARY KEY NOT NULL,
            assessment_id TEXT NOT NULL REFERENCES assessments(assessment_id),
            revision INTEGER NOT NULL CHECK(revision >= 1),
            report_generated_at TEXT NOT NULL,
            generation_status TEXT NOT NULL CHECK(generation_status IN ('ai_generated','deterministic_fallback')),
            provider TEXT,
            model TEXT,
            attempts INTEGER NOT NULL,
            error_code TEXT,
            format_version INTEGER NOT NULL,
            plan TEXT NOT NULL,
            UNIQUE (assessment_id, revision)
        )""")
        version = 3
    if version == 3:
        db.execute("""CREATE TABLE alert_preferences (
            organization_id TEXT PRIMARY KEY NOT NULL REFERENCES organizations(organization_id),
            assessment_saved INTEGER NOT NULL CHECK(assessment_saved IN (0,1)),
            relevant_findings INTEGER NOT NULL CHECK(relevant_findings IN (0,1))
        )""")
        # One inbox item even when both triggers apply. Ownership is inherited.
        db.execute("""CREATE TABLE alerts (
            assessment_id TEXT PRIMARY KEY NOT NULL REFERENCES assessments(assessment_id),
            created_at TEXT NOT NULL, read_at TEXT,
            assessment_saved INTEGER NOT NULL CHECK(assessment_saved IN (0,1)),
            findings TEXT NOT NULL
        )""")
        db.execute("PRAGMA user_version = 4")
    elif version != SCHEMA_VERSION:
        raise sqlite3.DatabaseError("Unknown business schema version")


@contextmanager
def _connection(write=False):
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(DATABASE, timeout=3)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        if write or db.execute("PRAGMA user_version").fetchone()[0] != SCHEMA_VERSION:
            db.execute("BEGIN IMMEDIATE")
            _migrate(db)
        yield db


_CURRENT = """SELECT o.organization_id, o.profile_id, o.created_at, r.revision, r.updated_at,
                     r.payload
              FROM organizations o JOIN profile_revisions r
                ON o.organization_id = r.organization_id AND o.current_revision = r.revision
              WHERE o.owner_hash = ?"""


def _read(db, owner, org_id):
    row = db.execute(_CURRENT + " AND o.organization_id = ?", (owner, org_id)).fetchone()
    if row is None:
        raise MissingOrganization()
    result = dict(row)
    result["profile"] = json.loads(result.pop("payload"))
    return result


def get(owner, org_id):
    with _connection() as db:
        return _read(db, owner, org_id)


def save_assessment(owner, assessment):
    org_id = str(assessment.organization_id)
    with _connection(write=True) as db:
        record = _read(db, owner, org_id)
        if (record["revision"] != assessment.profile_revision
                or record["profile_id"] != str(assessment.profile_id)):
            raise Conflict("The organization changed during assessment. Generate a new assessment.")
        # Keep private profile text in its original immutable revision only.
        payload = assessment.model_dump_json(exclude={
            "assessment_id", "organization_id", "profile_id", "profile_revision",
            "assessed_at", "prediction_reference", "business_context",
        })
        db.execute("""INSERT INTO assessments (assessment_id, organization_id, profile_revision,
                      assessed_at, prediction_reference, payload) VALUES (?, ?, ?, ?, ?, ?)""",
                   (str(assessment.assessment_id), org_id, assessment.profile_revision,
                    assessment.assessed_at.isoformat(timespec="microseconds"),
                    assessment.prediction_reference, payload))
        preferences = _preferences(db, org_id)
        relevant = [f.dependency for f in assessment.business_assessment.findings
                    if preferences["relevant_findings"] and f.level == "potential_relevance"]
        if preferences["assessment_saved"] or relevant:
            db.execute("""INSERT INTO alerts (assessment_id, created_at, assessment_saved, findings)
                          VALUES (?, ?, ?, ?)""",
                       (str(assessment.assessment_id), datetime.now(timezone.utc).isoformat(),
                        preferences["assessment_saved"], json.dumps(list(dict.fromkeys(relevant)))))


_SNAPSHOT = """SELECT a.assessment_id, a.assessed_at, a.profile_revision, a.prediction_reference,
                      a.organization_id, o.profile_id, a.payload, p.payload AS profile"""
_SNAPSHOT_SCOPE = """ FROM assessments a JOIN organizations o ON o.organization_id=a.organization_id
                      JOIN profile_revisions p ON p.organization_id=a.organization_id AND p.revision=a.profile_revision
                      WHERE o.owner_hash=? AND a.organization_id=?"""
_NEWEST = " ORDER BY a.assessed_at DESC, a.rowid DESC"


def _unpack(row):
    result = dict(row)
    result["business_context"] = json.loads(result.pop("profile"))
    payload = json.loads(result.pop("payload"))
    if not isinstance(payload, dict):
        raise ValueError("Invalid assessment payload")
    return payload | result


def read_assessment(owner, org_id, assessment_id=None):
    with _connection() as db:
        sql = _SNAPSHOT + _SNAPSHOT_SCOPE
        params = [owner, org_id]
        if assessment_id is not None:
            sql += " AND a.assessment_id = ?"
            params.append(assessment_id)
        row = db.execute(sql + _NEWEST + " LIMIT 1", params).fetchone()
        if row is None:
            raise MissingAssessment()
        return _unpack(row)


def report_metadata(owner, org_id, assessment_id):
    """One owner-scoped lookup for polling. No private profile, evidence or model plan."""
    with _connection() as db:
        row = db.execute("""
            SELECT r.report_id, r.assessment_id, r.revision, r.report_generated_at, r.generation_status,
                   r.provider, r.model, r.attempts, r.error_code, r.format_version
              FROM assessments a JOIN organizations o USING(organization_id)
              LEFT JOIN reports r USING(assessment_id)
             WHERE o.owner_hash=? AND a.organization_id=? AND a.assessment_id=?
             ORDER BY r.revision DESC LIMIT 1
        """, (owner, org_id, assessment_id)).fetchone()
        if row is None:
            raise MissingAssessment()
        return dict(row) if row["report_id"] else None


def _report_query(db, owner, org_id, assessment_id, report_id=None):
    sql = """SELECT r.* FROM reports r
             JOIN assessments a ON a.assessment_id = r.assessment_id
             JOIN organizations o ON o.organization_id = a.organization_id
             WHERE o.owner_hash = ? AND a.organization_id = ? AND a.assessment_id = ?"""
    params = [owner, org_id, assessment_id]
    if report_id is not None:
        sql += " AND r.report_id = ?"
        params.append(report_id)
    row = db.execute(sql + " ORDER BY r.revision DESC LIMIT 1", params).fetchone()
    if row is None:
        return None
    result = dict(row)
    result["plan"] = json.loads(result["plan"])
    return result


def read_report(owner, org_id, assessment_id, report_id=None):
    with _connection() as db:
        return _report_query(db, owner, org_id, assessment_id, report_id)


def save_report(owner, org_id, record):
    """The provider has finished. Compare revisions inside the write transaction."""
    with _connection(write=True) as db:
        row = db.execute("""SELECT 1 FROM assessments a JOIN organizations o
                            ON o.organization_id = a.organization_id
                            WHERE a.assessment_id = ? AND a.organization_id = ? AND o.owner_hash = ?""",
                         (record["assessment_id"], org_id, owner)).fetchone()
        if not row:
            raise MissingAssessment()
        previous = _report_query(db, owner, org_id, record["assessment_id"])
        if record["revision"] != (previous["revision"] + 1 if previous else 1):
            raise Conflict("A report was generated concurrently. Retrieve the latest revision.")
        db.execute("""INSERT INTO reports (report_id, assessment_id, revision, report_generated_at,
                      generation_status, provider, model, attempts, error_code, format_version, plan)
                      VALUES (:report_id, :assessment_id, :revision, :report_generated_at,
                      :generation_status, :provider, :model, :attempts, :error_code, :format_version, :plan)""",
                   {**record, "plan": json.dumps(record["plan"])})


def summaries(owner):
    with _connection() as db:
        rows = db.execute(_CURRENT + " ORDER BY updated_at DESC, o.organization_id", (owner,))
        result = []
        for row in rows:
            profile = json.loads(row["payload"])
            result.append({key: row[key] for key in ("organization_id", "revision", "updated_at")}
                          | {key: profile[key] for key in ("display_name", "industry")})
        return result


def save(owner, profile, org_id=None, revision=None):
    name = unicodedata.normalize("NFKC", profile.display_name)
    key = " ".join(name.casefold().split())
    with _connection(write=True) as db:
        stamp = datetime.now(timezone.utc).isoformat()
        if org_id is not None:
            current = _read(db, owner, org_id)
            if revision != current["revision"]:
                raise Conflict("This profile changed in another tab. Reload it before editing again.")
        duplicate = db.execute("SELECT organization_id FROM organizations WHERE owner_hash=? AND name_key=?",
                               (owner, key)).fetchone()
        if duplicate and duplicate["organization_id"] != org_id:
            raise Conflict("An organization with this name already exists in this browser.")
        if org_id is None:
            org_id = str(uuid4())
            version = 1
            db.execute("""INSERT INTO organizations
                          (organization_id, profile_id, owner_hash, name_key, current_revision, created_at)
                          VALUES (?, ?, ?, ?, ?, ?)""", (org_id, str(uuid4()), owner, key, version, stamp))
        else:
            version = revision + 1
            db.execute("""UPDATE organizations SET name_key=?, current_revision=?
                          WHERE organization_id=? AND owner_hash=?""", (key, version, org_id, owner))
        db.execute("""INSERT INTO profile_revisions (organization_id, revision, updated_at, payload)
                      VALUES (?, ?, ?, ?)""", (org_id, version, stamp, profile.model_dump_json()))
        return _read(db, owner, org_id)


def _check_owner(db, owner, org_id):
    if not db.execute("SELECT 1 FROM organizations WHERE owner_hash=? AND organization_id=?",
                      (owner, org_id)).fetchone():
        raise MissingOrganization()


def history(owner, org_id, offset, limit):
    """Batch the same immutable snapshots used for detail and report retrieval."""
    status = """, (SELECT generation_status FROM reports r WHERE r.assessment_id=a.assessment_id
                   ORDER BY r.revision DESC LIMIT 1) report_status"""
    with _connection() as db:
        _check_owner(db, owner, org_id)
        rows = db.execute(_SNAPSHOT + status + _SNAPSHOT_SCOPE + _NEWEST + " LIMIT ? OFFSET ?",
                          (owner, org_id, limit + 1, offset))
        return [_unpack(row) for row in rows]


def _preferences(db, org_id):
    row = db.execute("SELECT * FROM alert_preferences WHERE organization_id=?", (org_id,)).fetchone()
    return {k: bool(row and row[k]) for k in ("assessment_saved", "relevant_findings")}


def set_preferences(owner, org_id, settings):
    with _connection(write=True) as db:
        _check_owner(db, owner, org_id)
        db.execute("""INSERT INTO alert_preferences VALUES (?, ?, ?)
                      ON CONFLICT(organization_id) DO UPDATE SET
                      assessment_saved=excluded.assessment_saved, relevant_findings=excluded.relevant_findings""",
                   (org_id, settings.assessment_saved, settings.relevant_findings))
        return _preferences(db, org_id)


def inbox(owner, org_id, offset, limit):
    with _connection() as db:
        _check_owner(db, owner, org_id)
        rows = db.execute("""
            SELECT n.*, a.prediction_reference, a.assessed_at
              FROM alerts n JOIN assessments a USING(assessment_id)
             WHERE a.organization_id=? ORDER BY n.created_at DESC,n.rowid DESC LIMIT ? OFFSET ?
        """, (org_id, limit + 1, offset)).fetchall()
        items = [dict(row) | {"findings": json.loads(row["findings"]),
                              "assessment_saved": bool(row["assessment_saved"])} for row in rows[:limit]]
        return {"organization_id": org_id, "preferences": _preferences(db, org_id),
                "items": items, "more": len(rows) > limit}


def set_read(owner, org_id, assessment_id, read):
    with _connection(write=True) as db:
        _check_owner(db, owner, org_id)
        row = db.execute("""UPDATE alerts SET read_at=CASE WHEN ? THEN COALESCE(read_at, ?) END
                            WHERE assessment_id=? AND EXISTS (
                                SELECT 1 FROM assessments a WHERE a.assessment_id=alerts.assessment_id
                                AND a.organization_id=?)
                            RETURNING assessment_id,read_at""",
                         (read, datetime.now(timezone.utc).isoformat(), assessment_id, org_id)).fetchone()
        if not row:
            raise MissingAssessment()
        return dict(row)
