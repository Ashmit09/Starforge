"""History and inbox integration with the same isolated application as report tests."""
from contextlib import closing
import sqlite3

from fastapi.testclient import TestClient
import pytest

from heliosentry import api, observations
from heliosentry.business import storage
from heliosentry.business.api import PREFIX
from test_reports import BASE, INDUSTRIES, PRIVATE, client, create, provider

BOTH = {"assessment_saved": True, "relevant_findings": True}


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_timeline(client, monkeypatch, industry):
    reports, old = create(client, industry)
    root = PREFIX + "/" + old["organization_id"]
    path = root + "/assessments"
    assert client.get(path).json()["items"][0]["report_status"] is None
    monkeypatch.setenv("HELIO_REPORT_MODEL", "")
    assert client.post(reports, json={}).status_code == 200
    assert client.get(path).json()["items"][0]["report_status"] == "deterministic_fallback"
    provider(monkeypatch)
    monkeypatch.setenv("HELIO_REPORT_MODEL", "qwen3:4b")
    assert client.post(reports + "/regenerate", json={}).status_code == 201
    assert client.put(root, json={"revision":1, "profile":{"display_name":"Edited","industry":"aviation"}}).is_success
    latest = client.post(path, json={}).json()
    first = client.get(path+"?limit=1")
    assert "no-store" in first.headers["cache-control"]
    assert first.json()["more"]
    assert first.json()["items"][0]["assessment_id"] == latest["assessment_id"]
    result = client.get(path+"?limit=1&offset=1")
    assert not result.json()["more"] and PRIVATE not in result.text
    item, = result.json()["items"]
    assert item["industry"] == industry and item["profile_revision"] == 1
    assert item["prediction_reference"] == old["prediction_reference"]
    assert item["report_status"] == "ai_generated"
    for key in ("issued","horizon_h","probability"):
        assert item[key] == old["prediction"][key]
    assert item["relevance"] == old["business_assessment"]["relevance"]
    assert client.get(path+"/"+old["assessment_id"]).json() == old


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_demo_is_reproducible_and_isolated(client, industry):
    _, real = create(client, industry)
    history = PREFIX + "/" + real["organization_id"] + "/assessments"
    before = client.get(history).json()
    path = PREFIX + "/demos/" + industry
    data = client.get(path).json()
    assert data == client.get(path).json()
    assert data["simulated"] and "NOT A LIVE FORECAST" in data["label"]
    assert len(data["records"]) == 2
    ids = set()
    for row in data["records"]:
        a, r = row["assessment"], row["report"]
        assert a["simulated"] and r["simulated"]
        assert "Demo" in a["business_context"]["display_name"]
        assert a["business_context"]["industry"] == industry
        assert a["prediction"]["source"] == "simulation"
        assert not a["prediction"]["sources"] and a["scientific_context"]["readings"] is None
        assert not a["prediction"]["model_run"] and not a["prediction"]["flux_class"]
        assert a["prediction"] == r["solar_activity"]["forecast"]
        assert a["prediction_reference"] == r["prediction_reference"]
        assert a["business_assessment"]["findings"] == r["industry_implications"]["findings"]
        assert r["generation_status"] == "deterministic_fallback" and r["attempts"] == 0
        assert client.get(history + "/" + a["assessment_id"]).status_code == 404
        assert client.get(PREFIX+"/"+a["organization_id"]+"/alerts").status_code == 404
        ids.add(a["assessment_id"])
    assert len(ids) == 2
    assert client.get(history).json() == before
    assert len(client.get(PREFIX).json()["organizations"]) == 1


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_alert_triggers_and_status(client, industry):
    _, a = create(client, industry)
    org = PREFIX+"/"+a["organization_id"]
    path = org+"/alerts"
    assert not client.get(path).json()["items"]
    assert client.put(path+"/preferences",json=BOTH).json() == BOTH
    assert client.get(path).json()["preferences"] == BOTH
    new = client.post(org+"/assessments",json={}).json()
    event, = client.get(path).json()["items"]
    assert event["assessment_id"] == new["assessment_id"]
    assert event["prediction_reference"] == new["prediction_reference"]
    assert event["assessment_saved"] and event["created_at"] and not event["read_at"]
    assert event["findings"] == list(dict.fromkeys(f["dependency"] for f in new["business_assessment"]["findings"]
                                                 if f["level"] == "potential_relevance"))
    status = path+"/"+new["assessment_id"]
    seen = client.put(status,json={"read":True}).json()
    assert seen["read_at"] and client.put(status,json={"read":True}).json() == seen
    assert client.get(path).json()["items"][0]["read_at"] == seen["read_at"]
    assert client.put(status,json={"read":False}).json()["read_at"] is None
    assert client.get(org+"/assessments/latest").status_code == 200
    assert client.put(path+"/preferences",json={k:False for k in BOTH}).is_success
    assert client.post(org+"/assessments",json={}).is_success
    assert client.get(path).json()["items"] == [event]


@pytest.mark.parametrize("industry", ["power_infrastructure","satellite_operations"])
def test_no_independent_observation_no_relevance_alert(client, monkeypatch, industry):
    _, a = create(client, industry)
    org = PREFIX+"/"+a["organization_id"]
    path = org+"/alerts"
    assert client.put(path+"/preferences",json=BOTH | {"assessment_saved":False}).is_success
    assert client.post(org+"/assessments",json={}).is_success
    assert len(client.get(path).json()["items"]) == 1
    monkeypatch.setattr(observations, "scales", lambda: {})
    assert client.post(org+"/assessments",json={}).is_success
    assert len(client.get(path).json()["items"]) == 1


def test_history_and_alert_authorization(client):
    _, a = create(client)
    _, b = create(client,"aviation")
    org = PREFIX+"/"+a["organization_id"]
    other = PREFIX+"/"+b["organization_id"]
    path = org+"/alerts"
    assert client.put(path+"/preferences",json=BOTH).is_success
    item = client.post(org+"/assessments",json={}).json()
    suffix = "/alerts/"+item["assessment_id"]
    assert client.put(other+suffix,json={"read":True}).status_code == 404
    with closing(TestClient(api.app, base_url=BASE)) as stranger:
        assert stranger.get(path).status_code == 403
        assert stranger.get(PREFIX).status_code == 200
        assert stranger.get(org+"/assessments").status_code == 404
        assert stranger.get(path).status_code == 404
        assert stranger.put(path+"/preferences",json=BOTH).status_code == 404
        assert stranger.put(org+suffix,json={"read":True}).status_code == 404
    for payload in [BOTH | {"assessment_saved":1}, BOTH | {"email":True}, {}, BOTH | {"relevant_findings":"true"}]:
        assert client.put(path+"/preferences",json=payload).status_code == 422
    assert client.put(org+suffix,json={"read":"yes"}).status_code == 422
    assert client.get(org+"/assessments?limit=100").status_code == 422
    assert client.get(path+"?offset=-1").status_code == 422
    assert client.get(path).json()["items"][0]["read_at"] is None


def test_migration_and_atomic_event_failure(client):
    _, a = create(client)
    org = PREFIX+"/"+a["organization_id"]
    with closing(sqlite3.connect(storage.DATABASE)) as db, db:
        db.execute("DROP TABLE alerts")
        db.execute("DROP TABLE alert_preferences")
        db.execute("PRAGMA user_version=3")
    assert client.get(org+"/assessments/latest").json() == a
    assert client.put(org+"/alerts/preferences",json=BOTH).is_success
    with closing(sqlite3.connect(storage.DATABASE)) as db, db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 4
        db.execute("CREATE TRIGGER stop BEFORE INSERT ON alerts BEGIN SELECT RAISE(ABORT,'test'); END")
    assert client.post(org+"/assessments",json={}).status_code == 503
    assert client.get(org+"/assessments/latest").json() == a
    assert client.get(org+"/alerts").json()["items"] == []
