"""An isolated, lazily migrated SQLite store with immutable profile revisions."""
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import unicodedata
from uuid import uuid4

DATABASE = Path(__file__).resolve().parents[2] / "data" / "business.sqlite"
SCHEMA_VERSION = 3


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
        db.execute("PRAGMA user_version = 3")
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


def read_assessment(owner, org_id, assessment_id=None):
    with _connection() as db:
        sql = """SELECT a.assessment_id, a.organization_id, o.profile_id, a.profile_revision,
                        a.assessed_at, a.prediction_reference, a.payload, p.payload AS profile
                 FROM assessments a
                 JOIN organizations o ON o.organization_id = a.organization_id
                 JOIN profile_revisions p ON p.organization_id = a.organization_id
                       AND p.revision = a.profile_revision
                 WHERE o.owner_hash = ? AND a.organization_id = ?"""
        params = [owner, org_id]
        if assessment_id is not None:
            sql += " AND a.assessment_id = ?"
            params.append(assessment_id)
        row = db.execute(sql + " ORDER BY a.assessed_at DESC, a.rowid DESC LIMIT 1", params).fetchone()
        if row is None:
            raise MissingAssessment()
        result = dict(row)
        result["business_context"] = json.loads(result.pop("profile"))
        payload = json.loads(result.pop("payload"))
        if not isinstance(payload, dict):
            raise ValueError("Invalid assessment payload")
        return payload | result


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
