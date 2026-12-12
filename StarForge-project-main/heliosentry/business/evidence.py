"""Read the existing forecast and SWPC observations without running inference."""
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import re
from typing import Annotated, Literal

from pydantic import (AfterValidator, AwareDatetime, BaseModel, BeforeValidator, ConfigDict,
                      Field, StrictBool, ValidationError)

from .. import config, observations


def _require_timestamp(value):
    if not isinstance(value, (str, datetime)):
        raise ValueError("Expected a timestamp with a UTC offset")
    return value


Timestamp = Annotated[AwareDatetime, BeforeValidator(_require_timestamp),
                      AfterValidator(lambda t: t.astimezone(timezone.utc))]
Scale = Annotated[int, Field(strict=True, ge=0, le=5)]


class Source(BaseModel):
    source: str
    url: str
    status: Literal["current", "delayed", "archived", "unavailable"]
    origin: str
    observed: Timestamp | None = None
    fetched_at: Timestamp | None = None
    expires_at: Timestamp | None = None
    date_only: bool = False
    satellite: int | None = None
    units: str | None = None
    band: str | None = None


class ObservedFlare(BaseModel):
    peak: Timestamp
    cls: str = Field(pattern=r"^[ABCMX]\d+(?:\.\d+)?$")
    flux: float = Field(gt=0, allow_inf_nan=False)
    satellite: int | None = None


class Prediction(BaseModel):
    """An allowlist of /api/now fields. GOES flux_class is an observation."""
    model_config = ConfigDict(allow_inf_nan=False)
    issued: Timestamp
    valid_until: Timestamp
    generated: Timestamp | None = None
    horizon_h: int = Field(strict=True, gt=0)
    probability: float = Field(strict=True, ge=0, le=1)
    model_run: str | None = None
    stale: StrictBool
    sources: dict[str, Source]
    srs_issued: Timestamp | None = None
    flux_now: float | None = Field(default=None, ge=0)
    flux_class: str | None = None
    recent_flares: list[ObservedFlare] | None = None
    source: Literal["/api/now"] = "/api/now"
    target: Literal["at_least_one_M_or_stronger_peak"] = "at_least_one_M_or_stronger_peak"
    predicted_class: None = None
    event_time: None = None

    def check_inputs(self, at):
        """Additional ingestion checks only. Previously saved evidence stays immutable."""
        self.check_current(at)
        xray = self.sources["xrays"]
        if (xray.observed != self.issued or not xray.expires_at or not xray.fetched_at
                or not self.issued <= xray.fetched_at <= at or xray.origin != "network"):
            raise ForecastError("invalid_prediction", "The GOES observation does not match this forecast. Wait for an update.")

    def reference(self):
        # live.sqlite replaces older rows at the same issue time. Bind this
        # record to the exact retained forecast and its provenance instead.
        encoded = json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
        return "sha256:" + sha256(encoded.encode()).hexdigest()

    def check_current(self, at):
        if (self.horizon_h != config.HORIZON_H or
                self.valid_until - self.issued != timedelta(hours=self.horizon_h) or
                self.issued > at or (self.generated and self.generated > at)):
            raise ForecastError("invalid_window", "Check the forecast timestamps and horizon.")
        if at >= self.valid_until:
            raise ForecastError("expired_prediction", "The forecast window has closed.")
        # Mirror the GOES 15-minute age limit and the API's per-feed expiry.
        if (self.stale or at - self.issued > timedelta(minutes=15)
                or "xrays" not in self.sources or any(
                    s.status != "current" or (s.expires_at and s.expires_at <= at)
                    for s in self.sources.values())):
            raise ForecastError("stale_prediction", "Wait for a current forecast and refreshed inputs.")


class ForecastError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def read_prediction(provider):
    if provider is None:
        raise ForecastError("prediction_unavailable", "The forecast is unavailable.")
    try:
        raw = provider()
    except KeyError as exc:
        if exc.args == ("issued",):
            raise ForecastError("missing_timestamp", "The forecast has no issue time.") from exc
        raise ForecastError("invalid_prediction", "Incomplete forecast metadata.") from exc
    except Exception as exc:
        # A failing provider may carry internal errors or raw upstream data.
        raise ForecastError("prediction_unavailable", "The forecast is unavailable.") from exc
    if not isinstance(raw, dict):
        raise ForecastError("prediction_unavailable", "No forecast has been issued.")
    if raw.get("probability") is None:
        raise ForecastError("missing_probability", "The forecast has no probability.")
    if not raw.get("issued"):
        raise ForecastError("missing_timestamp", "The forecast has no issue time.")
    try:
        return Prediction.model_validate(raw)
    except ValidationError as exc:
        raise ForecastError("invalid_prediction", "The forecast or its source metadata is invalid.") from exc


class Readings(BaseModel):
    R: Scale
    S: Scale
    G: Scale


class Bulletin(BaseModel):
    product: str = Field(min_length=1, max_length=32)
    title: str = Field(min_length=1, max_length=500)
    issued: Timestamp


class GeomagneticBulletins(BaseModel):
    """Issue history only. The latest six SWPC products are not an active-warning list."""
    source: Literal["/api/alerts"] = "/api/alerts"
    status: Literal["current", "delayed", "unavailable"] = "unavailable"
    meta: Source | None = None
    items: list[Bulletin] = Field(default_factory=list, max_length=6)


def read_geomagnetic_bulletins(clock):
    try:
        raw = observations.alerts()
        meta = Source.model_validate(raw["meta"])
        at = clock()
        # A bulletin may have been issued days ago. The collection is aged
        # by retrieval, independently of the validity of each warning.
        if not meta.fetched_at or meta.fetched_at > at or not meta.expires_at:
            return GeomagneticBulletins()
        if meta.status != "current" or meta.origin != "network" or meta.expires_at <= at:
            return GeomagneticBulletins(status="delayed", meta=meta)
        items = [Bulletin.model_validate(item) for item in raw["items"]]
        if any(item.issued > at for item in items):
            return GeomagneticBulletins()
        # Match the actual subject line, never a mention in the boilerplate.
        matches = [item for item in items if re.search(r"\bgeomagnetic\b", item.title, re.I)]
        return GeomagneticBulletins(status="current", meta=meta, items=matches)
    except Exception:
        return GeomagneticBulletins()


class ScaleContext(BaseModel):
    source: Literal["/api/scales"] = "/api/scales"
    status: Literal["current", "delayed", "unavailable"] = "unavailable"
    meta: Source | None = None
    readings: Readings | None = None
    geomagnetic_bulletins: GeomagneticBulletins | None = None


def read_scales(clock):
    """Only the observed row is applicable. Ignore day-two outlook and imagery."""
    try:
        raw = observations.scales()
        meta = Source.model_validate(raw["meta"])
        readings = Readings.model_validate(raw)
        at = clock()
        if (not meta.observed or not meta.expires_at or not meta.fetched_at
                or not meta.observed <= meta.fetched_at <= at or meta.origin != "network"
                or raw.get("observed") != raw["meta"].get("observed")
                or meta.expires_at <= meta.observed):
            return ScaleContext()
        if meta.status != "current" or meta.origin != "network" or meta.expires_at <= at:
            return ScaleContext(status="delayed", meta=meta)
        return ScaleContext(status="current", meta=meta, readings=readings)
    except Exception:
        # The SWPC service is optional, and absence cannot be mapped to zero.
        return ScaleContext()
