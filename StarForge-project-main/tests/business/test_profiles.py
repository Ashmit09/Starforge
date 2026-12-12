"""Exercise the real router and isolated file storage without a forecast job."""
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from heliosentry.business import storage
from heliosentry.business.api import COOKIE, PREFIX, router


def browser():
    app = FastAPI()
    app.include_router(router)
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"], allow_headers=["*"])
    return TestClient(app, base_url="http://127.0.0.1:8000")


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "DATABASE", tmp_path / "data" / "business.sqlite")
    with browser() as c:
        response = c.get(PREFIX)
        assert response.json() == {"organizations": []}
        cookie = response.headers["set-cookie"].lower()
        assert "httponly" in cookie and "samesite=strict" in cookie and f"path={PREFIX}" in cookie
        yield c


MINIMAL = {"industry": "aviation", "display_name": "Sky operations"}


@pytest.mark.parametrize(("industry", "inputs"), [
    ("telecommunications", {"satellite_communications": "unknown", "gnss_timing": "yes", "hf_radio": "no"}),
    ("aviation", {"flight_routes": "A–B", "operational_categories": "Cargo",
                  "hf_communications": "yes", "gnss_navigation": "unknown"}),
    ("satellite_operations", {"communication_dependencies": "Relay"}),
    ("power_infrastructure", {"transmission_infrastructure": "Corridor", "transformer_information": "Group A",
                              "grid_dependencies": "Utilities"}),
])
def test_create_reopen_edit_and_remove(client, industry, inputs):
    asset = {"name": "Test asset", "notes": "Regional"}
    if industry == "satellite_operations":
        asset.update(orbit_category="LEO", orbital_parameters="Height in km", radiation_sensitivity="Unknown")
    data = dict(display_name="  Example  ", description="Operations", industry=industry,
                industry_inputs=inputs, locations=[{"label": "Region", "latitude": 0, "longitude": -180}],
                operating_regions=["North", "South"], assets=[asset], primary_concerns="Timing",
                dependencies="Network", critical_infrastructure="Sites", critical_services="Routing")
    r = client.post(PREFIX, json=data)
    assert r.status_code == 201
    org = r.json()
    profile = org["profile"]
    assert profile["display_name"] == "Example" and profile["industry_inputs"] == inputs
    assert org["revision"] == 1 and profile["assets"][0]["asset_id"]
    url = PREFIX + "/" + org["organization_id"]

    # New app and connection, same browser cookie. No process-local profiles.
    with browser() as reopened:
        reopened.cookies.update(client.cookies)
        assert reopened.get(url).json() == org
        profile["display_name"] = "New name"
        profile["operating_regions"] = ["West"]
        profile["assets"].append({"name": "Second"})
        change = reopened.put(url, json={"profile": profile, "revision": 1})
        assert change.status_code == 200
        second = change.json()
        assert second["profile_id"] == org["profile_id"] and second["revision"] == 2
        assert second["profile"]["assets"][0] == profile["assets"][0]
        second["profile"]["assets"].pop(0)
        final = reopened.put(url, json={"profile": second["profile"], "revision": 2}).json()
    assert client.get(url).json() == final
    assert final["profile"]["assets"][0]["name"] == "Second"
    assert final["profile"]["operating_regions"] == ["West"]
    with sqlite3.connect(storage.DATABASE) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == storage.SCHEMA_VERSION
        assert db.execute("SELECT count(*) FROM profile_revisions").fetchone()[0] == 3
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert client.cookies.get(COOKIE) not in str(db.execute("SELECT * FROM organizations").fetchall())


def test_minimal_and_private(client):
    result = client.post(PREFIX, json=MINIMAL).json()
    assert result["profile"]["locations"] == [] and result["profile"]["industry_inputs"]["hf_communications"] is None
    url = PREFIX + "/" + result["organization_id"]
    assert "no-store" in client.get(url).headers["cache-control"]
    with browser() as other:
        assert other.get(PREFIX).json() == {"organizations": []}
        for response in (other.get(url), other.put(url, json={"revision": 1, "profile": MINIMAL})):
            assert response.status_code == 404 and MINIMAL["display_name"] not in response.text
        assert other.post(PREFIX, json=MINIMAL).status_code == 201
    assert len(client.get(PREFIX).json()["organizations"]) == 1


def test_origin_and_browser_binding(client):
    with browser() as fresh:
        assert fresh.post(PREFIX, json=MINIMAL).status_code == 403
    foreign = {"Origin": "https://unrelated.example"}
    assert client.get(PREFIX, headers=foreign).status_code == 403
    assert client.post(PREFIX, headers=foreign, json=MINIMAL).status_code == 403
    assert client.post(PREFIX, content="abc").status_code == 415
    assert client.get("http://insecure.example" + PREFIX).status_code == 403
    assert "Secure" in client.get("https://secure.example" + PREFIX).headers["set-cookie"]
    assert client.post(PREFIX, headers={"Origin": "http://127.0.0.1:8000"}, json=MINIMAL).status_code == 201


@pytest.mark.parametrize("invalid", [
    {"display_name": "  "}, {"display_name": "x"*121}, {"industry": "unknown"},
    {"locations": [{"latitude": -90.1, "longitude": 0}]},
    {"locations": [{"latitude": 0, "longitude": 180.1}]},
    {"locations": [{"latitude": 23}]}, {"locations": [{"latitude": True, "longitude": 5}]},
    {"locations": [{}]}, {"operating_regions": [""]}, {"assets": [{"name": " "}]},
    {"industry_inputs": {"hf_communications": "maybe"}}, {"industry_inputs": {"gnss_timing": "yes"}},
    {"industry": "satellite_operations", "assets": [{"name": "S", "orbit_category": "invalid"}]},
    {"assets": [{"name": "S", "orbit_category": "LEO"}]}, {"owner_hash": "forged"},
    {"description": "x"*1001}, {"assets": [{"name": "test"}]*51},
])
def test_invalid_profiles_do_not_echo_values(client, invalid):
    payload = {**MINIMAL, "critical_services": "private marker", **invalid}
    result = client.post(PREFIX, json=payload)
    assert result.status_code == 422
    assert "private marker" not in result.text and isinstance(result.json()["detail"], str)
    assert not client.get(PREFIX).json()["organizations"]


def test_duplicate_and_version_conflict(client):
    a = client.post(PREFIX, json=MINIMAL).json()
    duplicate = {**MINIMAL, "display_name": " SKY   Operations "}
    assert client.post(PREFIX, json=duplicate).status_code == 409
    b = client.post(PREFIX, json={**MINIMAL, "display_name": "Other"}).json()
    path = PREFIX + "/" + b["organization_id"]
    assert client.put(path, json={"profile": duplicate, "revision": 1}).status_code == 409
    assert client.get(path).json() == b
    path = PREFIX + "/" + a["organization_id"]
    update = {"profile": {**MINIMAL, "industry_inputs": {"gnss_navigation": "no"}}, "revision": 1}
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.put(path, json=update), range(2)))
    assert sorted(response.status_code for response in responses) == [200, 409]
    assert client.get(path).json()["revision"] == 2


def test_concurrent_registration_in_main_app(tmp_path, monkeypatch):
    from heliosentry.api import app

    monkeypatch.setattr(storage, "DATABASE", tmp_path / "business.sqlite")
    # Exercise the mounted routes without starting the background forecast job.
    with closing(TestClient(app, base_url="http://localhost:5173")) as session:
        assert session.get(PREFIX).json() == {"organizations": []}

        def register(name):
            return session.post(PREFIX, json={**MINIMAL, "display_name": name},
                                headers={"Origin": "http://localhost:5173"})

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(register, ["Sky Ops", "  SKY   ops "]))
        assert sorted(r.status_code for r in responses) == [201, 409]
        organizations = session.get(PREFIX).json()["organizations"]
        assert len(organizations) == 1 and organizations[0]["revision"] == 1


def test_storage_error_and_rollback(client):
    created = client.post(PREFIX, json=MINIMAL).json()
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("""CREATE TRIGGER block_revision BEFORE INSERT ON profile_revisions
                      BEGIN SELECT RAISE(ABORT, 'internal path and secret'); END""")
    url = PREFIX + "/" + created["organization_id"]
    response = client.put(url, json={"profile": {**MINIMAL, "display_name": "Modified"}, "revision": 1})
    assert response.status_code == 503 and "secret" not in response.text
    assert client.get(url).json() == created
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("PRAGMA user_version = 999")
    assert client.get(PREFIX).status_code == 503


def test_duplicate_registration_is_atomic_per_browser(client):
    """Check the actual router even in environments without the forecasting stack."""
    def create(name):
        return client.post(PREFIX, json={**MINIMAL, "display_name": name})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(create, ["Field Ops", "  FIELD   ops  "]))
    assert sorted(r.status_code for r in responses) == [201, 409]
    items = client.get(PREFIX).json()["organizations"]
    assert len(items) == 1 and items[0]["revision"] == 1
    assert set(items[0]) == {"organization_id", "display_name", "industry", "revision", "updated_at"}


def test_industry_change_requires_a_matching_profile_and_preserves_original_revision(client):
    import json

    first = client.post(PREFIX, json={
        **MINIMAL, "industry_inputs": {"flight_routes": "Test corridor"},
        "assets": [{"name": "Test aircraft"}],
    }).json()
    url = PREFIX + "/" + first["organization_id"]
    change = {"industry": "power_infrastructure", "display_name": MINIMAL["display_name"]}
    mixed = {**change, "industry_inputs": first["profile"]["industry_inputs"]}
    assert client.put(url, json={"revision": 1, "profile": mixed}).status_code == 422
    assert client.get(url).json() == first
    result = client.put(url, json={"revision": 1, "profile": change}).json()
    assert result["profile_id"] == first["profile_id"] and result["revision"] == 2
    assert result["profile"]["industry"] == "power_infrastructure"
    assert "flight_routes" not in result["profile"]["industry_inputs"]
    assert result["profile"]["assets"] == []
    with closing(sqlite3.connect(storage.DATABASE)) as db:
        previous = db.execute(
            "SELECT payload FROM profile_revisions WHERE organization_id = ? AND revision = 1",
            (first["organization_id"],),
        ).fetchone()
        assert json.loads(previous[0]) == first["profile"]
