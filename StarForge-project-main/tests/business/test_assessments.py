"""Offline fixtures drive the real /api/now, business routes and SQLite migrations."""
from contextlib import closing
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import sqlite3
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from heliosentry import api, feeds, observations
from heliosentry.business import storage
from heliosentry.business.api import PREFIX
from heliosentry.business.exposure import illumination, solar_zenith

NOON = datetime(2024, 6, 21, 12, tzinfo=timezone.utc)
BASE = "http://127.0.0.1:8000"
SITE = {"latitude": 0, "longitude": 0, "label": "Site"}


def source(ttl=15):
    return dict(source="NOAA SWPC", url="https://example.test", origin="network", status="current",
                observed=feeds.iso(NOON), fetched_at=feeds.iso(NOON),
                expires_at=feeds.iso(NOON + timedelta(minutes=ttl)))


def forecast():
    return dict(probability=0.87654321, issued=feeds.iso(NOON), generated=feeds.iso(NOON),
                valid_until=feeds.iso(NOON + timedelta(hours=24)), horizon_h=24, model_run="test-run",
                recent_flares=[{"peak":feeds.iso(NOON - timedelta(hours=1)), "cls":"M1.2",
                                "flux":1.2e-5, "satellite":18}],
                sources={"xrays": source()}, flux_class="B3.2", flux_now=3.2e-7, stale=False)


@pytest.fixture
def env(monkeypatch, tmp_path):
    engine = SimpleNamespace(snapshot=forecast())
    scales = dict(observed=feeds.iso(NOON), R=0, S=0, G=0, meta=source(30), outlook={"G": 5})
    monkeypatch.setattr(storage, "DATABASE", tmp_path / "business.sqlite")
    monkeypatch.setitem(api.STATE, "engine", engine)
    monkeypatch.setattr(api, "utc_now", lambda: NOON)
    monkeypatch.setattr(feeds, "now", lambda: NOON)
    monkeypatch.setattr(observations, "scales", lambda: scales)
    monkeypatch.setattr(observations, "alerts", lambda: {"items": [], "meta": source(6)})
    with closing(TestClient(api.app, base_url=BASE)) as client:
        assert client.get(PREFIX).json() == {"organizations": []}
        yield SimpleNamespace(client=client, engine=engine, scales=scales)


def register(env, industry="telecommunications", **details):
    data = dict(display_name=industry, industry=industry, **details)
    result = env.client.post(PREFIX, json=data)
    assert result.status_code == 201, result.text
    return PREFIX + "/" + result.json()["organization_id"] + "/assessments"


def generate(env, path):
    response = env.client.post(path, json={})
    assert response.status_code == 201, response.text
    assert "no-store" in response.headers["cache-control"]
    return response.json()


def test_snapshot_and_profile_history(env, monkeypatch):
    client = env.client
    path = register(env, locations=[SITE], industry_inputs={"hf_radio": "yes"})
    assert client.get(path + "/latest").status_code == 404
    before = client.get("/api/now").json()
    first = generate(env, path)
    assert before == client.get("/api/now").json()
    p = first["prediction"]
    for key in ("probability", "issued", "generated", "valid_until", "horizon_h", "model_run", "flux_class"):
        assert p[key] == before[key]
    assert p["sources"]["xrays"]["observed"] == before["issued"]
    assert p["recent_flares"] == before["recent_flares"]
    assert p["predicted_class"] is None and p["event_time"] is None and p["source"] == "/api/now"
    assert p["target"] == "at_least_one_M_or_stronger_peak"
    assert first["physical_exposure"]["event_exposure"] == "insufficient_information"
    assert first["prediction_reference"] == generate(env, path)["prediction_reference"]

    edited = {**first["business_context"], "display_name": "Revised"}
    assert client.put(path.removesuffix("/assessments"), json={"revision": 1, "profile": edited}).status_code == 200
    # Same issue time can be replaced in live.sqlite. The saved forecast must remain distinct.
    env.engine.snapshot["probability"] = 0.0
    second = generate(env, path)
    assert second["profile_revision"] == 2 and second["business_context"] == edited
    assert second["prediction"]["probability"] == 0
    assert first["prediction_reference"] != second["prediction_reference"]
    assert first["business_assessment"] == second["business_assessment"]
    assert first["assessment_id"] != second["assessment_id"]

    env.engine.snapshot = None
    monkeypatch.setattr(feeds, "now", lambda: NOON + timedelta(days=10))
    with closing(TestClient(api.app, base_url=BASE)) as reopened:
        reopened.cookies.update(client.cookies)
        assert reopened.get(path + "/latest").json() == second
        assert reopened.get(path + "/" + first["assessment_id"]).json() == first


@pytest.mark.parametrize(("changes", "code"), [
    (None, "prediction_unavailable"), ({"probability": None}, "missing_probability"),
    ({"probability": 1.01}, "invalid_prediction"), ({"probability": True}, "invalid_prediction"),
    ({"probability": "0.5"}, "invalid_prediction"), ({"issued": None}, "missing_timestamp"),
    ({"issued": "2024-06-21T12:00:00"}, "invalid_prediction"), ({"horizon_h": 12}, "invalid_window"),
    ({"issued": feeds.iso(NOON + timedelta(hours=1))}, "invalid_window"),
    ({"valid_until": feeds.iso(NOON)}, "invalid_window"),
    ({"stale": True}, "stale_prediction"), ({"sources": {}}, "stale_prediction"),
    ({"sources": {"xrays": source(-1)}}, "stale_prediction"),
    ({"issued": feeds.iso(NOON - timedelta(hours=24)), "valid_until": feeds.iso(NOON)}, "expired_prediction"),
    ({"issued": feeds.iso(NOON - timedelta(minutes=16)),
      "valid_until": feeds.iso(NOON + timedelta(hours=23, minutes=44))}, "stale_prediction"),
])
def test_invalid_predictions_are_never_saved(env, monkeypatch, changes, code):
    path = register(env)
    if changes is None:
        env.engine.snapshot = None
    else:
        monkeypatch.setattr(api.app, "state", SimpleNamespace(forecast_provider=lambda: forecast() | changes))
    monkeypatch.setattr(observations, "scales", lambda: pytest.fail("should reject before reading NOAA"))
    result = env.client.post(path, json={})
    assert result.status_code == 503 and result.json()["detail"]["code"] == code
    assert env.client.get(path + "/latest").status_code == 404


def test_zenith_day_night_leap_year_and_offsets():
    equinox = datetime(2024, 3, 20, 12, tzinfo=timezone.utc)
    assert solar_zenith(0, 0, equinox) == pytest.approx(2, abs=0.35)
    assert solar_zenith(0, 180, equinox) > 177
    assert solar_zenith(0, -180, equinox) == pytest.approx(solar_zenith(0, 180, equinox))
    assert solar_zenith(0, 0, NOON) == pytest.approx(23.45, abs=.12)
    assert solar_zenith(35, 78, NOON) == solar_zenith(35, 78, NOON.astimezone(timezone(timedelta(hours=5.5))))
    assert solar_zenith(0, 90, equinox - timedelta(hours=6)) < 3
    assert illumination(90) == "near_horizon"
    assert illumination(solar_zenith(90, 0, NOON)) == "sunlit"
    assert illumination(solar_zenith(-90, 0, NOON)) == "night"


@pytest.mark.parametrize("lat,lon,at", [(91, 0, NOON), (20, -181, NOON), (float("nan"), 0, NOON),
                                        (True, 1, NOON), (0, 0, NOON.replace(tzinfo=None))])
def test_invalid_geometry(lat, lon, at):
    with pytest.raises(ValueError):
        solar_zenith(lat, lon, at)


@pytest.mark.parametrize("hf,locations,level", [
    ("unknown", [SITE], "insufficient_information"), ("yes", [], "insufficient_information"),
    ("yes", [{"label": "Location"}], "insufficient_information"),
    ("no", [SITE], "limited_relevance"), ("yes", [{"latitude": -89, "longitude": 0}], "limited_relevance"),
    ("yes", [{"latitude": 0, "longitude": 180}], "potential_relevance"),
])
def test_hf_screening(env, hf, locations, level):
    env.engine.snapshot.update(probability=1.0, flux_class="X5")
    result = generate(env, register(env, locations=locations, assets=[{"name": "Hub"}],
                                    industry_inputs={"hf_radio": hf, "gnss_timing": "yes",
                                                     "satellite_communications": "yes"}))
    business = result["business_assessment"]
    assert business["relevance"]["level"] == level
    assert any("GNSS" in s for s in business["missing_information"])
    assert any("Satellite" in s for s in business["missing_information"])
    assert business["asset_review"][0]["asset_id"] == result["business_context"]["assets"][0]["asset_id"]
    physical = result["physical_exposure"]
    if level == "potential_relevance":
        sample = physical["sites"][0]["sampling"]
        assert sample["illumination_at_issue"] == "night" and sample["sunlit_samples"] > 0
        assert sum(sample[k] for k in ("sunlit_samples", "night_samples", "near_horizon_samples")) == 145
    if not locations or "latitude" not in locations[0]:
        assert any("coordina" in m.lower() for m in physical["missing_information"])


def test_aviation_is_conditional(env):
    result = generate(env, register(env, "aviation", locations=[SITE], operating_regions=["North"],
                      primary_concerns="Coverage", industry_inputs={"flight_routes": "Polar corridor",
                      "operational_categories": "Cargo", "hf_communications": "yes", "gnss_navigation": "yes"}))
    business = result["business_assessment"]
    assert business["relevance"]["basis"] == "hf_daylight"
    assert any("polar" in s for s in business["monitoring"])
    assert any("Flight times" in s for s in business["missing_information"])
    assert any("particle" in s for s in business["missing_information"])
    assert any("GNSS" in s for s in business["missing_information"])
    assert any("concerns" in s for s in business["preventive_considerations"])
    assert not any("cancel" in s or "divert" in s for s in business["monitoring"])


@pytest.mark.parametrize("industry,key,details", [
    ("power_infrastructure", "G", {"operating_regions": ["South"], "industry_inputs":{"transformer_information":"T"}}),
    ("satellite_operations", "S", {"assets": [{"name":"A", "orbit_category":"GEO", "radiation_sensitivity":"Unknown"}]}),
])
def test_separate_scales_only(env, monkeypatch, industry, key, details):
    path = register(env, industry, **details)
    env.engine.snapshot.update(probability=1, flux_class="X9")
    env.scales.update(R=5)
    env.scales["S" if key == "G" else "G"] = 5
    quiet = generate(env, path)
    assert quiet["business_assessment"]["relevance"]["level"] == "limited_relevance"
    assert quiet["scientific_context"]["readings"][key] == 0
    env.scales[key] = 2
    active = generate(env, path)
    assessment = active["business_assessment"]
    assert assessment["relevance"]["level"] == "potential_relevance"
    assert key + "2" in assessment["relevance"]["reason"]
    assert active["prediction_reference"] == quiet["prediction_reference"]
    if key == "S":
        assert assessment["asset_review"][0]["missing_fields"] == ["orbital_parameters"]
        assert "radiation sensitivity" in assessment["findings"][0]["missing_information"]
        assert any("dose" in line for line in assessment["limitations"])
    else:
        assert any("induced current" in line for line in assessment["limitations"])

    env.scales["meta"]["status"] = "delayed"
    delayed = generate(env, path)
    assert delayed["scientific_context"]["readings"] is None
    assert delayed["business_assessment"]["relevance"]["level"] == "insufficient_information"

    def outage():
        raise RuntimeError("internal secret")

    monkeypatch.setattr(observations, "scales", outage)
    unavailable = generate(env, path)
    assert unavailable["scientific_context"]["status"] == "unavailable"
    assert "internal secret" not in str(unavailable)
    assert unavailable["business_assessment"]["relevance"]["level"] == "insufficient_information"


def test_access_control_and_no_forecast_override(env):
    path = register(env, "aviation")
    second = register(env, "satellite_operations")
    item = generate(env, path)
    by_id = "/" + item["assessment_id"]
    assert env.client.get(second + by_id).status_code == 404
    assert env.client.post(path, json={"probability": .1}).status_code == 422
    assert env.client.post(path, json={}, headers={"Origin":"https://example.net"}).status_code == 403
    assert env.client.post(f"{PREFIX}/{uuid4()}/assessments", json={}).status_code == 404
    with closing(TestClient(api.app, base_url=BASE)) as other:
        other.get(PREFIX)
        assert other.post(path, json={}).status_code == 404
        assert other.get(path + "/latest").status_code == 404
        assert other.get(path + by_id).status_code == 404


def test_v1_upgrade_and_failed_write(env):
    path = register(env)
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("DROP TABLE alerts")
        db.execute("DROP TABLE alert_preferences")
        db.execute("DROP TABLE reports")
        db.execute("DROP TABLE assessments")
        db.execute("PRAGMA user_version=1")
    saved = generate(env, path)
    with sqlite3.connect(storage.DATABASE) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == storage.SCHEMA_VERSION
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        db.execute("""CREATE TRIGGER block_assessment BEFORE INSERT ON assessments
                      BEGIN SELECT RAISE(ABORT, 'internal secret'); END""")
    result = env.client.post(path, json={})
    assert result.status_code == 503 and "secret" not in result.text
    assert env.client.get(path + "/latest").json() == saved


def test_concurrent_profile_edit_is_detected(env, monkeypatch):
    path = register(env, "aviation")

    def update_during_observation():
        org = path.removesuffix("/assessments")
        result = env.client.put(org, json={"revision":1, "profile":{"display_name":"Changed", "industry":"aviation"}})
        assert result.status_code == 200
        return env.scales

    monkeypatch.setattr(observations, "scales", update_during_observation)
    assert env.client.post(path, json={}).status_code == 409
    assert env.client.get(path + "/latest").status_code == 404


def test_forecast_expires_while_waiting_for_swpc(env, monkeypatch):
    path = register(env)

    def delayed_report():
        monkeypatch.setattr(feeds, "now", lambda: NOON + timedelta(minutes=16))
        return env.scales

    monkeypatch.setattr(observations, "scales", delayed_report)
    result = env.client.post(path, json={})
    assert result.status_code == 503 and result.json()["detail"]["code"] == "stale_prediction"
    assert env.client.get(path + "/latest").status_code == 404


def test_incomplete_evidence_and_optional_fields(env):
    env.scales["G"] = 8
    env.engine.snapshot.pop("model_run")
    env.engine.snapshot.pop("recent_flares")
    result = generate(env, register(env, "power_infrastructure"))
    assert result["scientific_context"]["readings"] is None
    assert result["prediction"]["model_run"] is None
    assert result["prediction"]["recent_flares"] is None
    assert result["business_assessment"]["relevance"]["level"] == "insufficient_information"


def test_tampered_reference_and_invalid_saved_coordinates_are_rejected(env):
    path = register(env, locations=[SITE])
    generate(env, path)
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("UPDATE assessments SET prediction_reference='wrong'")
        db.execute("UPDATE profile_revisions SET payload=json_set(payload, '$.locations[0].latitude', 91)")
    result = env.client.post(path, json={})
    assert result.status_code == 422 and result.json()["detail"]["code"] == "invalid_profile"
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("UPDATE profile_revisions SET payload=json_set(payload, '$.locations[0].latitude', 0)")
    assert env.client.get(path + "/latest").status_code == 503


def test_v2_snapshot_evidence_and_single_provider_call(env, monkeypatch):
    path = register(env, "power_infrastructure", operating_regions=["North"],
                    industry_inputs={"transformer_information": "Banks"})
    calls = {"forecast": 0, "alerts": 0, "scales": 0}

    def counted(key, value):
        def get():
            calls[key] += 1
            return value
        return get

    alerts = {"meta": source(6), "items": [
        {"product": "K05W", "title": "WARNING: Geomagnetic K-index of 5 expected", "issued": feeds.iso(NOON)},
        {"product": "TIVA", "title": "ALERT: Type IV Radio Emission", "issued": feeds.iso(NOON)}]}
    monkeypatch.setattr(api.app, "state", SimpleNamespace(forecast_provider=counted("forecast", forecast())))
    monkeypatch.setattr(observations, "alerts", counted("alerts", alerts))
    monkeypatch.setattr(observations, "scales", counted("scales", env.scales))
    saved = generate(env, path)
    assert saved["rules_version"] == "2"
    assert saved["scientific_context"]["geomagnetic_bulletins"]["items"] == alerts["items"][:1]
    grid = saved["business_assessment"]["findings"][0]
    assert grid["evidence"]["bulletin_indices"] == [0]
    assert grid["evidence"]["scale_observations"][0]["observed"] == feeds.iso(NOON)
    assert grid["level"] == "limited_relevance" and grid["implication"] is None
    env.scales.update(G=4)
    assert env.client.get(path + "/latest").json() == saved
    assert env.client.get(path + "/" + saved["assessment_id"]).json() == saved
    assert calls == {"forecast": 1, "alerts": 1, "scales": 1}


@pytest.mark.parametrize("failure", ["outage", "expired", "cache", "future", "invalid"])
def test_unavailable_grid_bulletins_cannot_override_observations(env, monkeypatch, failure):
    path = register(env, "power_infrastructure", operating_regions=["North"],
                    industry_inputs={"transmission_infrastructure": "Lines"})
    env.scales.update(G=2)

    def alerts():
        if failure == "outage":
            raise OSError("private marker")
        meta = source(-1 if failure == "expired" else 6)
        if failure == "cache":
            meta["origin"] = "cache"
        issued = NOON + timedelta(hours=int(failure == "future"))
        item = {"product": "K05W", "title": "WARNING: Geomagnetic K-index of 5 expected", "issued": feeds.iso(issued)}
        return {"items": [None if failure == "invalid" else item], "meta": meta}

    monkeypatch.setattr(observations, "alerts", alerts)
    saved = generate(env, path)
    notices = saved["scientific_context"]["geomagnetic_bulletins"]
    assert notices["status"] != "current" and not notices["items"]
    assert "private marker" not in str(saved)
    assert saved["business_assessment"]["relevance"]["level"] == "potential_relevance"
    assert "Current NOAA bulletin feed" in saved["business_assessment"]["missing_information"]


def test_industry_registry_and_unchanged_prediction(env, monkeypatch):
    monkeypatch.setattr(observations, "alerts", lambda: pytest.fail("unexpected bulletin fetch"))
    a = register(env, "telecommunications", locations=[SITE], industry_inputs={"hf_radio": "yes"})
    b = register(env, "aviation", locations=[SITE], industry_inputs={"hf_communications": "no"})
    c = register(env, "satellite_operations", assets=[{"name":"Orbiter", "orbit_category":"LEO"}])
    x, y, z = (generate(env, path) for path in (a, b, c))
    assert x["prediction"] == y["prediction"] == z["prediction"]
    assert x["prediction_reference"] == y["prediction_reference"] == z["prediction_reference"]
    assert x["business_assessment"]["relevance"]["level"] == "potential_relevance"
    assert y["business_assessment"]["relevance"]["level"] == "limited_relevance"
    assert {f["topic"] for f in x["business_assessment"]["findings"]} == {
        "hf_radio", "gnss_timing", "terrestrial_network", "satellite_backhaul"}
    assert {f["topic"] for f in y["business_assessment"]["findings"]} == {
        "hf_radio", "gnss_navigation", "flight_radiation"}
    for assessment, path in zip((x, y, z), (a, b, c)):
        assert assessment["organization_id"] in path
        for finding in assessment["business_assessment"]["findings"]:
            assert finding["dependency"] and finding["reason"] and finding["limitations"]
            assert finding["evidence"]["profile_fields"]


def test_version_one_history_still_readable_and_invalid_evidence_rejected(env):
    path = register(env, "aviation")
    record = generate(env, path)
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("""UPDATE assessments SET payload=json_set(
                    payload, '$.business_assessment.findings[0].evidence.site_indices', json('[42]'))""")
    assert env.client.get(path + "/latest").status_code == 503
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute("""UPDATE assessments SET payload=json_remove(json_set(payload, '$.rules_version','1'),
                    '$.business_assessment.findings', '$.business_assessment.routes',
                    '$.scientific_context.geomagnetic_bulletins')""")
    historical = env.client.get(path + "/latest").json()
    assert historical["rules_version"] == "1" and historical["business_assessment"]["findings"] == []
    assert historical["prediction_reference"] == record["prediction_reference"]


@pytest.mark.parametrize("industry,inputs", [
    ("power_infrastructure", {}), ("satellite_operations", {}),
    ("aviation", {"hf_communications":"no"}), ("telecommunications", {"hf_radio":"no"}),
])
def test_daylight_does_not_create_unrelated_hf_dependencies(env, industry, inputs):
    a = generate(env, register(env, industry, locations=[SITE], industry_inputs=inputs))
    exposure = a["physical_exposure"]
    assert exposure["sites"][0]["sampling"]["sunlit_samples"] > 0
    assert "HF" not in exposure["finding"]
    assert not any("HF" in gap for gap in exposure["missing_information"])


@pytest.mark.parametrize("patch", [
    {"origin":"cache"}, {"observed":None}, {"expires_at":None},
    {"observed":feeds.iso(NOON - timedelta(minutes=1))},
    {"fetched_at":feeds.iso(NOON + timedelta(minutes=1))},
])
def test_unverifiable_goes_provenance_cannot_create_assessment(env, patch):
    path = register(env)
    env.engine.snapshot["sources"]["xrays"].update(patch)
    response = env.client.post(path, json={})
    assert response.status_code == 503
    assert not env.client.get(path).json()["items"]


@pytest.mark.parametrize("patch", [{"origin":"cache"}, {"fetched_at":None},
                                    {"fetched_at":feeds.iso(NOON + timedelta(hours=1))}])
def test_inconsistent_scale_metadata_withheld(env, patch):
    env.scales["meta"].update(patch)
    env.scales["S"] = 5
    a = generate(env, register(env, "satellite_operations", assets=[{"name":"Test","orbit_category":"LEO"}]))
    assert a["scientific_context"]["readings"] is None
    assert a["business_assessment"]["relevance"]["level"] == "insufficient_information"


@pytest.mark.parametrize("statement", [
    "UPDATE assessments SET prediction_reference='unmatched'",
    "UPDATE assessments SET payload=json_set(payload,'$.physical_exposure.sites[0].location_index',2)",
    "UPDATE assessments SET payload=json_set(payload,'$.business_assessment.potential_impacts',json_array('unexpected'))",
])
def test_history_and_detail_share_integrity_checks(env, statement):
    path = register(env, locations=[SITE])
    generate(env, path)
    with sqlite3.connect(storage.DATABASE) as db:
        db.execute(statement)
    assert env.client.get(path).status_code == 503
    assert env.client.get(path+"/latest").status_code == 503


@pytest.mark.parametrize("industry", ["telecommunications","aviation","satellite_operations","power_infrastructure"])
def test_full_cycle_preserves_original_prediction(env, industry, monkeypatch):
    monkeypatch.setenv("HELIO_REPORT_MODEL", "")
    client = env.client
    prediction = client.get("/api/now").json()
    path = register(env, industry, locations=[SITE])
    root = path.removesuffix("/assessments")
    assert client.put(root+"/alerts/preferences",json={"assessment_saved":True,"relevant_findings":True}).is_success
    original = generate(env, path)
    detail = path+"/"+original["assessment_id"]
    for suffix in ("/reports", "/reports/regenerate"):
        report = client.post(detail+suffix, json={}).json()
        assert report["solar_activity"]["forecast"] == original["prediction"]
    assert client.get(path).json()["items"][0]["prediction_reference"] == original["prediction_reference"]
    assert client.put(root+"/alerts/"+original["assessment_id"],json={"read":True}).is_success
    assert client.get(PREFIX+"/demos/"+industry).is_success
    assert client.get(detail).json() == original
    assert client.get("/api/now").json() == prediction
