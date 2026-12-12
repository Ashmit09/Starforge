"""Read-only display sources. Neither feeds nor failures affect model inputs."""
from datetime import datetime, timezone
from functools import lru_cache
import time

import requests
from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api")
HV = "https://api.helioviewer.org/v2/"
SOURCES = {"171": 10, "193": 11, "304": 13, "hmi": 19}


@lru_cache(maxsize=128)
def _lookup(channel, minute):
    target = datetime.fromtimestamp(minute * 60, timezone.utc)
    result = requests.get(HV + "getClosestImage/", params={
        "sourceId": SOURCES[channel], "date": target.strftime("%Y-%m-%dT%H:%M:%SZ")
    }, timeout=9)
    result.raise_for_status()
    data = result.json()
    stamp = datetime.fromisoformat(data["date"]).replace(tzinfo=timezone.utc)
    if abs((stamp-target).total_seconds()) > 12*3600:
        raise ValueError("No image within 12 hours")
    when = stamp.strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"observed": when, "channel": channel, "id": str(data["id"]),
            "url": (HV + f"takeScreenshot/?date={when}&imageScale=2.4204409"
                    f"&layers=[{SOURCES[channel]},1,100]&x0=0&y0=0&width=900&height=900&display=true")}


@router.get("/sdo")
def observation(channel: str, at: datetime):
    if channel not in SOURCES or at.tzinfo is None or at.year < 2011 or at.timestamp() > time.time()+300:
        raise HTTPException(422, "Choose an SDO channel and a past UTC timestamp")
    try:
        return _lookup(channel, int(at.timestamp()//60))
    except (requests.RequestException, KeyError, ValueError, TypeError) as exc:
        raise HTTPException(503, "No matching SDO observation available") from exc


@lru_cache(maxsize=2)
def _scales(minute):
    result = requests.get("https://services.swpc.noaa.gov/products/noaa-scales.json", timeout=8)
    result.raise_for_status()
    row = result.json()["0"]
    observed = datetime.fromisoformat(row["DateStamp"]+"T"+row["TimeStamp"]).replace(tzinfo=timezone.utc)
    if not -300 <= time.time()-observed.timestamp() <= 1800:
        raise ValueError("Outdated scales")
    values = {k: int(row[k]["Scale"]) for k in "RSG"}
    if not all(0 <= v <= 5 for v in values.values()):
        raise ValueError("Invalid scale")
    return {**values, "observed": observed.isoformat()}


@router.get("/scales")
def scales():
    try:
        return _scales(int(time.time()//60))
    except (requests.RequestException, KeyError, ValueError, TypeError) as exc:
        raise HTTPException(503, "NOAA scales unavailable") from exc
