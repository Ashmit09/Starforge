"""Validated SWPC snapshots. Source time and time of retrieval serve different purposes."""
import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

log = logging.getLogger("heliosentry.feeds")
UTC = timezone.utc


def now():
    return datetime.now(UTC)


def timestamp(value):
    # SWPC bulletin times and Helioviewer JP2 dates without an offset are UTC.
    stamp = datetime.fromisoformat(value)
    stamp = stamp.astimezone(UTC) if stamp.tzinfo else stamp.replace(tzinfo=UTC)
    if stamp > now() + timedelta(minutes=5):
        raise ValueError("future observation")
    return stamp


def iso(stamp):
    return stamp.astimezone(UTC).isoformat().replace("+00:00", "Z") if stamp else None


def download(url, params=None):
    for attempt in range(2):
        try:
            response = requests.get(url, params=params, headers={"User-Agent": "HelioSentry/1.0"},
                                    timeout=(3, 9))
            response.raise_for_status()
            return response
        except requests.RequestException as exc:
            if attempt or (exc.response is not None and exc.response.status_code < 500):
                raise
            time.sleep(.35)


class Feed:
    """Single-flight cache with a bounded retry interval and a validated disk fallback."""

    def __init__(self, url, parse, path: Path, ttl, max_age, seed=None):
        self.url, self.parse, self.path = url, parse, path
        self.ttl, self.max_age, self.seed = ttl, max_age, seed
        self.lock = threading.Lock()
        self.retry_at = 0
        self.value = self.observed = self.fetched = None
        self.origin = "unavailable"

    def _restore(self):
        for path in (self.path, self.seed):
            if not path or not path.is_file():
                continue
            try:
                value, observed = self.parse(path.read_bytes())
                fetched = None if path == self.seed else datetime.fromtimestamp(path.stat().st_mtime, UTC)
                self.value, self.observed, self.fetched = value, observed, fetched
                self.origin = "archive" if path == self.seed else "cache"
                return
            except (ValueError, KeyError, TypeError, IndexError, OSError, OverflowError) as exc:
                log.warning("Ignoring invalid %s cache (%s)", path.name, type(exc).__name__)

    def _refresh(self):
        # On restart also compare the first upstream response to the last
        # validated disk snapshot. Never overwrite it with a regressed feed.
        if self.value is None and self.path.is_file():
            self._restore()
        try:
            raw = download(self.url).content
            value, observed = self.parse(raw)
            if observed and self.observed and observed < self.observed:
                raise ValueError("provider returned an older snapshot")
        except (requests.RequestException, ValueError, KeyError, TypeError, IndexError, OverflowError) as exc:
            if self.value is None:
                self._restore()
            elif self.origin == "network":
                self.origin = "cache"
            log.warning("%s refresh failed (%s), serving %s", self.path.name, type(exc).__name__, self.origin)
            self.retry_at = time.monotonic() + min(45, self.ttl)
            return

        self.value, self.observed, self.fetched, self.origin = value, observed, now(), "network"
        self.retry_at = time.monotonic() + self.ttl
        try:
            self.path.parent.mkdir(exist_ok=True, parents=True)
            temp = self.path.with_suffix(f".{os.getpid()}.tmp")
            temp.write_bytes(raw)
            temp.replace(self.path)
        except OSError:
            log.warning("Could not persist %s, retaining in memory", self.path.name)

    def read(self):
        with self.lock:
            if time.monotonic() >= self.retry_at:
                self._refresh()
            # Event lists can legitimately be empty for days. Their freshness is
            # determined by retrieval, never by the last event's peak time.
            reference = (self.observed or self.fetched) if self.max_age else self.fetched
            expiry = reference + timedelta(seconds=self.max_age or 3*self.ttl) if reference else None
            stale = self.origin != "network" or not expiry or now() > expiry
            status = "unavailable" if self.value is None else "archived" if self.origin == "archive" else (
                "delayed" if stale else "current")
            return self.value, {
                "source": "NOAA SWPC", "url": self.url, "origin": self.origin, "status": status,
                "observed": iso(self.observed), "fetched_at": iso(self.fetched), "expires_at": iso(expiry),
            }
