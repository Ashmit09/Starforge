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
    assert 0 <= snap["probability"] <= 1
    assert snap["alert"] == (snap["probability"] >= snap["threshold"])
    assert snap["drivers"] and snap["stale"]
    assert set(snap["stale_sources"]) == set(live.ENDPOINTS)
    assert client.get("/api/health").json()["stale"]
    flux = client.get("/api/flux?hours=1").json()
    assert flux["t"][-1] == snap["issued"]
    assert flux["xrsb"][-1] == pytest.approx(snap["flux_now"], abs=1e-12)
    assert client.get("/api/history?days=1").json()["live"]["t"][-1] == snap["issued"]


@pytest.mark.skipif(not (C.ROOT / "web/dist/index.html").exists(), reason="frontend not built")
def test_a9_dashboard_bundle(client):
    import re

    page = client.get("/")
    assert page.status_code == 200
    assert 'name="heliosentry-build" content="a9"' in page.text
    scripts = re.findall(r'src="(/assets/[^"]+\.js)"', page.text)
    assert scripts and any("Operations briefing" in client.get(src).text for src in scripts)
    assert "Operations briefing" in client.get("/HelioSentry.html").text
