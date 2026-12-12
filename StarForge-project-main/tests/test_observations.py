"""Offline contract and cache tests. All readings here are test fixtures."""
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from types import SimpleNamespace

import pytest
import requests
from fastapi import FastAPI
from fastapi.testclient import TestClient

from heliosentry import feeds, live, observations as obs


def test_normalize_input_and_keep_reported_class():
    rows = [{"energy": "0.1-0.8nm", "satellite": 18, "flux": 1e-6, "time_tag": "2024-05-14T17:30:00+05:30"}]
    frame, date = live._parse("xrays", json.dumps(rows))
    assert feeds.iso(date) == "2024-05-14T12:00:00Z"
    assert frame.attrs["satellite"] == 18
    assert frame.xrsa.isna().all()
    peak = {"max_time": rows[0]["time_tag"], "max_xrlong": 1.27e-5, "max_class": "M1.2"}
    events, stamp = live._parse("flares", json.dumps([peak]))
    assert stamp == date and events.cls.tolist() == ["M1.2"]
    assert live._parse("flares", "[]")[1] is None


@pytest.mark.parametrize("name, row", [
    ("xrays", {"energy": "0.1-0.8nm", "time_tag": "2024-05-14T12:00Z", "flux": -1}),
    ("xrays", {"energy": "0.1-0.8nm", "time_tag": "2999-01-01T12:00Z", "flux": 1e-6}),
    ("flares", {"max_class": "unclassified", "max_xrlong": 1e-5, "max_time": "2024-05-14T12:00Z"}),
    ("probs", {"date": "2024-01-06", "m_class_1_day": 101}),
    ("probs", {"date": "2024-01-06", "m_class_1_day": None}),
    ("regions", {"observed_date": "2024-01-06", "region": 1, "m_flare_probability": -10}),
])
def test_invalid_noaa_record_rejected(name, row):
    with pytest.raises(ValueError):
        live._parse(name, json.dumps([row]))


def test_region_report_requires_issue_time():
    with pytest.raises(ValueError):
        live.parse_srs_live("I. Regions with Sunspots\nNone\nIA.")


def scales_at(stamp):
    return json.dumps({"0": {"DateStamp": str(stamp.date()), "TimeStamp": "00:00:00",
                             "R": {"Scale": "0"}, "S": {"Scale": "1"}, "G": {"Scale": "2"}},
                       "2": {"DateStamp": str(stamp.date()+timedelta(days=1)), "G": {"Scale": "3"}}}).encode()


def test_scale_forecast_separate_from_observation():
    stamp = feeds.timestamp("2024-05-14")
    raw = scales_at(stamp)
    data, observed = obs.parse_scales(raw)
    assert observed == stamp and data["G"] == 2 and data["outlook"] == {"date": "2024-05-15", "G": 3}
    assert obs.parse_scales(raw.replace(b"2024-05-15", b"2024-05-12"))[0]["outlook"] is None
    with pytest.raises(ValueError):
        obs.parse_scales(raw.replace(b'"2"', b'"9"'))


def test_alerts_sort_by_issue_and_allow_quiet_periods():
    data, latest = obs.parse_alerts(json.dumps([
        {"issue_datetime": "2024-05-14 01:00:00", "product_id": "test", "message": "SUMMARY fixture"},
        {"issue_datetime": "2024-05-14 02:04:00", "product_id": "test", "message": "header\nALERT fixture\nbody"},
    ]))
    assert data["items"][0]["title"] == "ALERT fixture"
    assert feeds.iso(latest) == "2024-05-14T02:04:00Z"
    assert obs.parse_alerts("[]") == ({"items": []}, None)


def test_feed_single_flight_and_cache_integrity(tmp_path, monkeypatch):
    path = tmp_path / "scales.json"
    stamp = feeds.now()
    raw = scales_at(stamp)
    calls = []
    replies = iter([raw, b"<html>", scales_at(stamp-timedelta(days=1))])

    def get(url, **kwargs):
        calls.append(url)
        return SimpleNamespace(content=next(replies), raise_for_status=lambda: None)

    monkeypatch.setattr(feeds.requests, "get", get)
    feed = feeds.Feed("test", obs.parse_scales, path, 60, 86400)
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: feed.read(), range(8)))
    assert calls == ["test"] and all(r == results[0] for r in results)
    first, meta = results[0]
    assert meta["status"] == "current"
    feed.retry_at = 0
    cached, later = feed.read()
    assert cached == first and later["status"] == "delayed" and later["fetched_at"] == meta["fetched_at"]
    restarted = feeds.Feed("test", obs.parse_scales, path, 60, 86400)
    assert restarted.read()[0] == first and path.read_bytes() == raw


def test_no_source_returns_unavailable_and_limits_retries(tmp_path, monkeypatch):
    calls = []

    def fail(url, **kwargs):
        calls.append(kwargs["timeout"])
        raise requests.Timeout()

    monkeypatch.setattr(feeds.requests, "get", fail)
    monkeypatch.setattr(feeds.time, "sleep", lambda _: None)
    feed = feeds.Feed("test", obs.parse_alerts, tmp_path / "alerts.json", 60, None)
    monkeypatch.setattr(obs, "alert_feed", feed)
    assert feed.read()[1]["status"] == "unavailable"
    assert client.get("/api/alerts").status_code == 503
    assert len(calls) == 2


app = FastAPI()
app.include_router(obs.router)
client = TestClient(app)


@pytest.fixture(autouse=True)
def isolate_images(monkeypatch):
    obs._query.cache_clear()
    obs._pixels.cache_clear()
    monkeypatch.setattr(feeds.requests, "get", lambda *args, **kwargs: pytest.fail("unexpected network access"))


def test_imagery_is_paired_by_id_and_cached(monkeypatch):
    calls = []
    webp = b"RIFF\x10\0\0\0WEBPVP8L" + bytes(8)

    def reply(url, params=None):
        calls.append(url)
        if params:
            assert params["sourceId"] == 11
            return SimpleNamespace(json=lambda: {"name": "AIA 193", "id": 123, "date": "2024-05-14 12:00:09"})
        assert "id=123&" in url
        return SimpleNamespace(headers={"Content-Type": "image/webp"}, content=webp)

    monkeypatch.setattr(obs, "download", reply)
    path = "/api/sdo?channel=193&at=2024-05-14T12:00:00Z"
    data = client.get(path).json()
    assert data["observed"] == "2024-05-14T12:00:09Z" and data["status"] == "archived"
    assert data["instrument"] == "AIA" and data["wavelength_angstrom"] == 193
    assert client.get(data["url"]).content == webp
    assert client.get(path).json() == data and len(calls) == 2


def test_rejects_unavailable_wrong_channel_or_corrupt_imagery(monkeypatch):
    assert client.get("/api/sdo?channel=999").status_code == 422
    assert client.get("/api/sdo?channel=hmi&at=2024-05-14T12:00:00").status_code == 422
    data = {"name": "AIA 171", "id": 123, "date": "2024-05-14 12:00:09"}
    monkeypatch.setattr(obs, "download", lambda *a: SimpleNamespace(json=lambda: data, headers={}, content=b"bad"))
    for channel, date in [("193", "2024-05-14"), ("171", "2024-01-01"), ("171", "2024-05-14")]:
        assert client.get(f"/api/sdo?channel={channel}&at={date}T12:00:00Z").status_code == 503


def test_latest_image_remains_dated_after_failure(monkeypatch):
    query = obs._query("171", None)
    stamp = feeds.iso(feeds.now()-timedelta(hours=2))
    monkeypatch.setattr(obs, "_lookup", lambda *a: {"observed": stamp})
    assert query.get("171", None)["status"] == "delayed"
    query.retry_at = 0

    def fail(*args):
        raise requests.Timeout()

    monkeypatch.setattr(obs, "_lookup", fail)
    fallback = query.get("171", None)
    assert fallback["cached_fallback"] and fallback["observed"] == stamp
