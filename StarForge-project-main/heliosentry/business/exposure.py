"""Ground illumination screening. No flare time is sampled or assigned."""
from calendar import isleap
from datetime import datetime, timedelta, timezone
from math import acos, cos, degrees, isfinite, pi, radians, sin
from typing import Literal

from pydantic import Field

from .evidence import Prediction
from .profiles import Aviation, Dependency, Fields, Profile, Telecom

STEP_MINUTES = 10
HORIZON_MARGIN = 1.0


def solar_zenith(latitude: float, longitude: float, when: datetime) -> float:
    """NOAA GML fractional-year approximation, geometric zenith in degrees."""
    if (not isinstance(when, datetime) or when.utcoffset() is None
            or any(type(x) not in (int, float) or not isfinite(x) or abs(x) > limit
                   for x, limit in ((latitude, 90), (longitude, 180)))):
        raise ValueError("Expected geographic coordinates and an offset-aware time")
    utc = when.astimezone(timezone.utc)
    minutes = utc.hour * 60 + utc.minute + (utc.second + utc.microsecond / 1e6) / 60
    gamma = 2 * pi / (366 if isleap(utc.year) else 365) * (
        utc.timetuple().tm_yday - 1 + minutes / 1440 - 0.5)
    eq_time = 229.18 * (0.000075 + 0.001868 * cos(gamma) - 0.032077 * sin(gamma)
                        - 0.014615 * cos(2 * gamma) - 0.040849 * sin(2 * gamma))
    decl = (0.006918 - 0.399912 * cos(gamma) + 0.070257 * sin(gamma)
            - 0.006758 * cos(2 * gamma) + 0.000907 * sin(2 * gamma)
            - 0.002697 * cos(3 * gamma) + 0.00148 * sin(3 * gamma))
    hour_angle = radians((minutes + eq_time + 4 * longitude) / 4 - 180)
    lat = radians(latitude)
    cosine = sin(lat) * sin(decl) + cos(lat) * cos(decl) * cos(hour_angle)
    return degrees(acos(max(-1.0, min(1.0, cosine))))


def illumination(zenith):
    if abs(zenith - 90) <= HORIZON_MARGIN:
        return "near_horizon"
    return "sunlit" if zenith < 90 else "night"


class Sampling(Fields):
    zenith_at_issue_deg: float = Field(ge=0, le=180)
    illumination_at_issue: Literal["sunlit", "night", "near_horizon"]
    sunlit_samples: int = Field(ge=0)
    night_samples: int = Field(ge=0)
    near_horizon_samples: int = Field(ge=0)


class Site(Fields):
    location_index: int = Field(ge=0)
    label: str | None
    sampling: Sampling | None
    limitation: str | None = None


class PhysicalExposure(Fields):
    hf_dependency: Dependency
    sites: list[Site]
    event_exposure: Literal["insufficient_information"] = "insufficient_information"
    finding: str
    missing_information: list[str]
    method: str = "NOAA GML geometric solar zenith at issue and through valid_until, east-positive longitude"
    method_source: str = "https://gml.noaa.gov/grad/solcalc/solareqns.PDF"
    sample_interval_minutes: int = STEP_MINUTES
    horizon_margin_deg: float = HORIZON_MARGIN


def evaluate(profile: Profile, forecast: Prediction) -> PhysicalExposure:
    hf = None
    if isinstance(profile, Telecom):
        hf = profile.industry_inputs.hf_radio
    elif isinstance(profile, Aviation):
        hf = profile.industry_inputs.hf_communications

    missing = ["Exact flare time within the forecast window"]
    if not profile.locations:
        missing.append("Geographic coordinates for operating locations")
    if hf == "yes":
        missing.append("Timed HF propagation paths and link measurements")
    elif isinstance(profile, (Telecom, Aviation)) and hf != "no":
        missing.append("Confirmed HF radio dependence")

    sites = []
    for i, site in enumerate(profile.locations):
        if site.latitude is None or site.longitude is None:
            missing.append(f"Coordinates for location {i + 1}")
            sites.append(Site(location_index=i, label=site.label, sampling=None,
                              limitation="Insufficient coordinates for solar geometry."))
            continue
        angles = [solar_zenith(site.latitude, site.longitude, forecast.issued + timedelta(minutes=m))
                  for m in range(0, forecast.horizon_h * 60 + 1, STEP_MINUTES)]
        states = [illumination(a) for a in angles]
        sample = Sampling(zenith_at_issue_deg=round(angles[0], 4), illumination_at_issue=states[0],
                          sunlit_samples=states.count("sunlit"), night_samples=states.count("night"),
                          near_horizon_samples=states.count("near_horizon"))
        sites.append(Site(location_index=i, label=site.label, sampling=sample))

    if not any(s.sampling for s in sites):
        finding = "No site has coordinates. Event-time illumination cannot be established."
    elif hf != "yes":
        finding = ("Site samples describe ground lighting only. The forecast supplies no flare time, "
                   "so illumination during a possible event is unknown.")
    elif any(s.sampling and s.sampling.sunlit_samples for s in sites):
        finding = ("Daylight occurs in the sampled window. Flare X-rays could increase HF absorption "
                   "along sunlit paths if timing overlaps. The forecast gives no event time.")
    else:
        finding = ("No clear daylight in the site samples. Other parts of an HF path could still be sunlit. "
                   "Event-time conditions are unknown.")
    return PhysicalExposure(hf_dependency=hf or "unknown", sites=sites, finding=finding, missing_information=missing)
