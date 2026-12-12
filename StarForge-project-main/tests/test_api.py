"""API smoke tests against the committed artifacts (no network)."""
import os

import pytest

from heliosentry import config as C

pytestmark = pytest.mark.skipif(not (C.ARTIFACTS / "metrics.json").exists(), reason="model not built")


@pytest.fixture(scope="module")
def client():
    os.environ["HELIO_NO_POLL"] = "1"
    from fastapi.testclient import TestClient
    from heliosentry.api import app
    with TestClient(app) as c:
        yield c


def test_skill(client):
    r = client.get("/api/skill").json()
    assert "HelioSentry" in r["models"] and 0 <= r["models"]["HelioSentry"]["Brier"] <= 1


def test_compare(client):
    r = client.get("/api/compare").json()
    assert r["summary"]["n_days"] > 300


def test_replay(client):
    ev = client.get("/api/replay").json()["events"]
    assert ev
    one = client.get(f"/api/replay/{ev[0]['id']}").json()
    assert one["hours"] and 0 <= one["hours"][0]["p"] <= 1
    assert client.get("/api/replay/..%2Fmeta").status_code in (400, 404)
    assert client.get("/api/does-not-exist").status_code == 404
    r = client.get("/..%2F..%2Fheliosentry%2Fconfig.py")
    assert "ROOT = Path" not in r.text                     # no files outside web/dist


def test_model_and_history(client):
    assert client.get("/api/model").json()["n_features"] > 30
    h = client.get("/api/history?days=7").json()
    assert h["archive"]["status"] == "archived"
    assert all(h["archive"]["t"][0] <= event["peak"] <= h["archive"]["t"][-1] for event in h["m_flares"])
    assert len(h["archive"]["t"]) == len(h["archive"]["p"]) > 100


def test_native_forecast_cycle(client, monkeypatch, tmp_path):
    """Exercise the actual saved model, offline fallback and API in isolation."""
    from heliosentry import api, live

    def offline(*args, **kwargs):
        raise live.requests.ConnectionError("offline test")

    monkeypatch.setattr(live.requests, "get", offline)
    monkeypatch.setattr(live, "CACHE", tmp_path)
    monkeypatch.setattr(C, "LIVE_DB", tmp_path / "test.sqlite")
    engine = live.LiveEngine()
    monkeypatch.setitem(api.STATE, "engine", engine)
    engine.cycle()
    snap = client.get("/api/now").json()
    import math
    import pandas as pd

    card = client.get("/api/model").json()
    trace = snap["inference"]
    architecture = card["architecture"]
    assert snap["model_run"] == card["mlflow_run_id"]
    assert snap["horizon_h"] == card["horizon_h"] == 24
    assert pd.Timestamp(snap["valid_until"]) - pd.Timestamp(snap["issued"]) == pd.Timedelta(hours=24)
    names = [field["name"] for field in architecture["features"]]
    assert names == engine.fc.features
    row = pd.DataFrame([trace["values"]], columns=names, dtype=float)
    assert row.xr_now.iloc[0] == pytest.approx(math.log10(snap["flux_now"]))
    assert trace["standardized"] == pytest.approx(engine.fc.lr[:-1].transform(row)[0].tolist())
    assert trace["lightgbm"] == pytest.approx(engine.fc.model.predict(row)[0])
    assert trace["logistic"] == pytest.approx(engine.fc.lr.predict_proba(row)[0, 1])
    assert trace["raw"] == pytest.approx((trace["lightgbm"]+trace["logistic"])/2)
    assert trace["raw"] == pytest.approx(engine.fc.raw(row)[0])
    assert engine.fc.predict(row)[0] == pytest.approx(snap["probability"])
    assert architecture["tree_count"] == engine.fc.model.num_trees()
    assert trace["first_leaf"] == int(engine.fc.model.predict(row, pred_leaf=True)[0, 0])
    assert [p[1] for p in architecture["isotonic"]] == engine.fc.cal.y_thresholds_.tolist()
    assert 0 <= snap["probability"] <= 1
    assert snap["alert"] == (snap["probability"] >= snap["threshold"])
    explanation = snap["explanation"]
    assert explanation["scale"] == "mean_member_log_odds"
    assert pd.Timestamp(explanation["explained_at"]).tzinfo
    tree = explanation["members"]["lightgbm"]
    lr = explanation["members"]["logistic"]
    # Independent native LightGBM contributions and fitted logistic coefficients.
    native = engine.fc.model.predict(row, pred_contrib=True)[0]
    assert tree["impacts"] == pytest.approx(native[:-1])
    assert tree["baseline"] == pytest.approx(native[-1])
    coef = engine.fc.lr.named_steps["logisticregression"].coef_[0]
    assert lr["impacts"] == pytest.approx(coef * trace["standardized"])
    for key, member in explanation["members"].items():
        assert member["baseline"] + sum(member["impacts"]) == pytest.approx(member["score"])
        assert 1/(1+math.exp(-member["score"])) == pytest.approx(trace[key])
    means = [(a+b)/2 for a,b in zip(tree["impacts"],lr["impacts"])]
    assert explanation["baseline"] + sum(means) == pytest.approx(explanation["score"])
    for d in snap["drivers"]:
        assert d["impact"] == pytest.approx(means[names.index(d["feature"])])
    assert snap["drivers"] and snap["stale"]
    assert set(snap["stale_sources"]) == set(live.ENDPOINTS)
    assert client.get("/api/health").json()["stale"]
    assert all(meta["status"] == "archived" and meta["fetched_at"] is None for meta in snap["sources"].values())
    assert snap["sources"]["srs"]["observed"] == snap["srs_issued"]
    assert snap["sources"]["probs"]["observed"] == snap["noaa"]["date"]
    assert client.get("/api/compare").json()["today"]["stale"]
    assert client.get("/api/flux?hours=0").status_code == 422
    flux = client.get("/api/flux?hours=1").json()
    assert flux["meta"] == snap["sources"]["xrays"]
    assert flux["interval_minutes"] == 1 and flux["aggregation"] == "observed"
    assert flux["t"][-1] == snap["issued"]
    assert flux["xrsb"][-1] == pytest.approx(snap["flux_now"], abs=1e-12)
    assert client.get("/api/history?days=1").json()["live"]["t"][-1] == snap["issued"]
    def fail_shap(*args):
        raise RuntimeError("offline explanation test")
    monkeypatch.setattr(engine.explainer, "local", fail_shap)
    degraded = engine.cycle()
    assert degraded["explanation"] is None and not degraded["drivers"]
    assert degraded["probability"] == snap["probability"]


@pytest.mark.skipif(not (C.ROOT / "web/dist/index.html").exists(), reason="frontend not built")
def test_a9_dashboard_bundle(client):
    import re

    page = client.get("/")
    assert page.status_code == 200
    assert 'name="heliosentry-build" content="a9"' in page.text
    scripts = re.findall(r'src="(/assets/[^"]+\.js)"', page.text)
    assert scripts and any("Operations briefing" in client.get(src).text for src in scripts)
    assert "Operations briefing" in client.get("/HelioSentry.html").text
