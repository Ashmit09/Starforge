"""Read-only display sources. Neither feeds nor failures affect model inputs."""
import json
import logging
import re
import threading
import time
from datetime import datetime, timedelta
from functools import lru_cache

import requests
from fastapi import APIRouter, HTTPException, Response

from . import config as C
from .feeds import Feed, download, iso, now, timestamp

log = logging.getLogger("heliosentry.observations")
router = APIRouter(prefix="/api")
HV = "https://api.helioviewer.org/v2/"
SOURCES = {"171": (10, "AIA 171"), "193": (11, "AIA 193"), "304": (13, "AIA 304"),
           "hmi": (19, "HMI Mag")}
CACHE = C.DATA / "live_cache"


def _scale(value):
    if str(value) not in {"0", "1", "2", "3", "4", "5"}:
        raise ValueError("invalid scale")
    return int(value)


def parse_scales(raw):
    payload = json.loads(raw)
    row = payload["0"]
    observed = timestamp(row["DateStamp"] + "T" + row["TimeStamp"])
    values = {k: _scale(row[k]["Scale"]) for k in "RSG"}
    # NOAA day 2 is a forecast for the following UTC day, never a reading.
    outlook = None
    try:
        day = payload["2"]
        date = datetime.fromisoformat(day["DateStamp"]).date()
        if date == observed.date() + timedelta(days=1):
            outlook = {"date": date.isoformat(), "G": _scale(day["G"]["Scale"])}
    except (KeyError, ValueError, TypeError):
        log.info("NOAA day-two G outlook unavailable")
    return {**values, "observed": iso(observed), "outlook": outlook}, observed


def parse_alerts(raw):
    rows = json.loads(raw)
    if not isinstance(rows, list):
        raise ValueError("expected SWPC bulletins")
    items = []
    for row in rows:
        issued = timestamp(row["issue_datetime"])
        message = row["message"]
        product = row["product_id"]
        if not isinstance(message, str) or not message.strip() or not isinstance(product, str):
            raise ValueError("invalid bulletin")
        lines = [s.strip() for s in message.splitlines()]
        title = next((s for s in lines if re.match(r"^(ALERT|WATCH|WARNING|SUMMARY|CANCEL|EXTENDED|CONTINUED)", s)), product)
        items.append((issued, {"issued": iso(issued), "product": product, "title": title, "message": message}))
    items.sort(key=lambda item: item[0], reverse=True)
    return {"items": [item for _, item in items[:6]]}, items[0][0] if items else None


scale_feed = Feed(C.SWPC + "/products/noaa-scales.json", parse_scales, CACHE/"scales.json", 55, 1800)
alert_feed = Feed(C.SWPC + "/products/alerts.json", parse_alerts, CACHE/"alerts.json", 120, None)


def _report(feed):
    data, meta = feed.read()
    if data is None:
        raise HTTPException(503, "No validated NOAA report available")
    return {**data, "meta": meta}


@router.get("/scales")
def scales():
    return _report(scale_feed)


@router.get("/alerts")
def alerts():
    return _report(alert_feed)


def _remote(image_id):
    return HV + f"downloadImage/?id={image_id}&width=768&type=webp"


@lru_cache(maxsize=32)
def _pixels(image_id):
    # A JP2 ID identifies one specific frame. Never look up a moving 'latest'
    # URL after choosing the timestamp.
    r = download(_remote(image_id))
    data = r.content
    if (r.headers.get("Content-Type", "").split(";")[0] != "image/webp"
            or data[:4] != b"RIFF" or data[8:12] != b"WEBP" or len(data) < 24
            or int.from_bytes(data[4:8], "little") + 8 != len(data)):
        raise ValueError("invalid image response")
    return data


def _lookup(channel, target):
    source_id, name = SOURCES[channel]
    data = download(HV + "getClosestImage/", {"sourceId": source_id, "date": iso(target)}).json()
    stamp = timestamp(data["date"])
    image_id = str(data["id"])
    if (data["name"] != name or not re.fullmatch(r"[1-9][0-9]{0,11}", image_id)
            or abs(stamp-target) > timedelta(hours=12)):
        raise ValueError("no matching SDO frame")
    _pixels(image_id)
    return {"observed": iso(stamp), "channel": channel, "id": image_id,
            "instrument": name.split()[0], "wavelength_angstrom": None if channel == "hmi" else int(channel),
            "url": f"/api/sdo/image/{image_id}", "original": _remote(image_id),
            "source": "NASA SDO via Helioviewer", "fetched_at": iso(now())}


class ImageQuery:
    def __init__(self):
        self.lock = threading.Lock()
        self.data = None
        self.retry_at = 0
        self.failed = False

    def get(self, channel, at):
        with self.lock:
            if time.monotonic() >= self.retry_at:
                try:
                    self.data = _lookup(channel, at or now().replace(microsecond=0))
                    self.failed = False
                    self.retry_at = time.monotonic() + (86400 if at else 300)
                except (requests.RequestException, KeyError, ValueError, TypeError, OverflowError) as exc:
                    log.warning("SDO %s lookup failed (%s)", channel, type(exc).__name__)
                    self.failed = True
                    self.retry_at = time.monotonic() + 60
            if self.data is None:
                raise HTTPException(503, "No matching SDO observation available")
            expires = timestamp(self.data["observed"]) + timedelta(hours=1)
            state = "archived" if at else "delayed" if self.failed or now() > expires else "current"
            return {**self.data, "status": state, "cached_fallback": self.failed,
                    "expires_at": None if at else iso(expires)}


@lru_cache(maxsize=96)
def _query(channel, at):
    return ImageQuery()


@router.get("/sdo")
def observation(channel: str, at: datetime | None = None):
    if channel not in SOURCES or (at is not None and (
            at.tzinfo is None or at.year < 2011 or at > now()+timedelta(minutes=5))):
        raise HTTPException(422, "Choose an SDO channel and a past UTC timestamp")
    target = timestamp(at.isoformat()).replace(microsecond=0) if at else None
    return _query(channel, target).get(channel, target)


@router.get("/sdo/image/{image_id}")
def pixels(image_id: str):
    if not re.fullmatch(r"[1-9][0-9]{0,11}", image_id):
        raise HTTPException(422, "Invalid image identifier")
    try:
        return Response(_pixels(image_id), media_type="image/webp",
                        headers={"Cache-Control": "public, max-age=86400, immutable"})
    except (ValueError, requests.RequestException) as exc:
        raise HTTPException(503, "SDO image unavailable") from exc
