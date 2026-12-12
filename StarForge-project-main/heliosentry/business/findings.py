"""Shared industry findings. All evidence is scoped to the enclosing assessment."""
from dataclasses import dataclass
from typing import Literal

from pydantic import Field, UUID4

from .evidence import Prediction, Scale, ScaleContext, Timestamp
from .exposure import PhysicalExposure
from .profiles import Fields, Profile

Level = Literal["insufficient_information", "limited_relevance", "potential_relevance"]
Topic = Literal["hf_radio", "gnss_timing", "satellite_backhaul", "terrestrial_network",
                "gnss_navigation", "flight_radiation", "spacecraft_electronics",
                "spacecraft_communications", "grid_induction", "grid_dependencies"]


def described(value):
    """An explicit missing-data marker is not evidence of installed equipment."""
    return bool(value) and value.strip().casefold() not in {
        "", "-", "?", "n/a", "na", "none", "unknown", "unspecified", "not applicable", "not available",
    }


class Relevance(Fields):
    level: Level
    basis: Literal["hf_daylight", "observed_radiation", "observed_geomagnetic"]
    reason: str


class AssetReview(Fields):
    asset_id: UUID4
    consideration: str
    missing_fields: list[str]


class RouteReview(Fields):
    line: int = Field(ge=1)
    latitude_hint: Literal["polar", "high_latitude", "unknown"]
    start: Timestamp | None = None
    end: Timestamp | None = None
    window_overlap: Literal["unknown", "overlaps", "outside"] = "unknown"


class ScaleEvidence(Fields):
    scale: Literal["R", "S", "G"]
    value: Scale
    observed: Timestamp
    relative_to_issue: Literal["before_issue", "at_or_after_issue"]


class Evidence(Fields):
    # References resolve against the snapshot, never against the current profile.
    profile_fields: list[str] = Field(min_length=1)
    asset_ids: list[UUID4] = Field(default_factory=list)
    uses_forecast_window: bool = False
    scale_observations: list[ScaleEvidence] = Field(default_factory=list)
    site_indices: list[int] = Field(default_factory=list)
    sunlit_site_indices: list[int] = Field(default_factory=list)
    sunlit_region_indices: list[int] = Field(default_factory=list)
    route_lines: list[int] = Field(default_factory=list)
    bulletin_indices: list[int] = Field(default_factory=list)


class Finding(Fields):
    topic: Topic
    dependency: str = Field(min_length=1)
    level: Level = "insufficient_information"
    reason: str = Field(min_length=1)
    evidence: Evidence
    implication: str | None = None
    monitoring: list[str] = Field(default_factory=list)
    preventive_considerations: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(min_length=1)


class BusinessAssessment(Fields):
    relevance: Relevance
    potential_impacts: list[str] = Field(default_factory=list)
    asset_review: list[AssetReview] = Field(default_factory=list)
    monitoring: list[str] = Field(default_factory=list)
    preventive_considerations: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    # Empty on historical version 1 snapshots.
    findings: list[Finding] = Field(default_factory=list)
    routes: list[RouteReview] = Field(default_factory=list)


@dataclass(frozen=True)
class Inputs:
    profile: Profile
    prediction: Prediction
    exposure: PhysicalExposure
    context: ScaleContext

    def observation(self, key):
        when = self.context.meta.observed
        return ScaleEvidence(scale=key, value=getattr(self.context.readings, key), observed=when,
                             relative_to_issue="before_issue" if when < self.prediction.issued else "at_or_after_issue")

    def evidence(self, *fields, scales="", **refs):
        observations = [self.observation(key) for key in scales] if self.context.readings else []
        return Evidence(profile_fields=list(fields), scale_observations=observations, **refs)

    def site_indices(self):
        return [s.location_index for s in self.exposure.sites if s.sampling]

    def sunlit_indices(self):
        return [s.location_index for s in self.exposure.sites if s.sampling and s.sampling.sunlit_samples]

    def sunlit_regions(self):
        # Only associate a reported operating region with an identically labelled
        # sampled site. No geocoding or assumption that a site represents a region.
        def normalized(label):
            return " ".join(label.casefold().split())

        daylight = set(self.sunlit_indices())
        labels = {normalized(s.label) for s in self.exposure.sites if s.label and s.location_index in daylight}
        return [i for i, name in enumerate(self.profile.operating_regions) if normalized(name) in labels]


def context_relevance(basis, value, sufficient, requirement):
    scale = "S" if basis == "observed_radiation" else "G"
    if not sufficient or value is None:
        return Relevance(level="insufficient_information", basis=basis,
                         reason=f"Monitoring relevance requires {requirement} and a current NOAA {scale} reading.")
    return Relevance(level="potential_relevance" if value else "limited_relevance", basis=basis,
                     reason=f"NOAA reports {scale}{value} with {requirement} on file. "
                            "This separate observation supports a monitoring decision only.")


_TOPICS = {
    "telecommunications": {"hf_radio", "gnss_timing", "satellite_backhaul", "terrestrial_network"},
    "aviation": {"hf_radio", "gnss_navigation", "flight_radiation"},
    "satellite_operations": {"spacecraft_electronics", "spacecraft_communications"},
    "power_infrastructure": {"grid_induction", "grid_dependencies"},
}


def validate_findings(data: Inputs, result: BusinessAssessment, assessed_at):
    """Validate references against this snapshot, including on historical reads."""
    profile = data.profile
    if {f.topic for f in result.findings} != _TOPICS[profile.industry]:
        raise ValueError("Industry findings mismatch")
    notices = data.context.geomagnetic_bulletins
    if (notices is not None) != (profile.industry == "power_infrastructure"):
        raise ValueError("Bulletin context mismatch")
    if notices and notices.status == "current":
        meta = notices.meta
        if (not meta or meta.status != "current" or meta.origin != "network" or not meta.fetched_at
                or not meta.expires_at or not meta.fetched_at <= assessed_at < meta.expires_at
                or any(item.issued > assessed_at for item in notices.items)):
            raise ValueError("Invalid bulletin timestamps")
    elif notices and notices.items:
        raise ValueError("Unavailable bulletins cannot support a finding")

    ids = {a.asset_id for a in profile.assets}
    fields = set(type(profile).model_fields)
    fields.update("industry_inputs." + name for name in type(profile.industry_inputs).model_fields)
    route_text = getattr(profile.industry_inputs, "flight_routes", None) or ""
    lines = {i for i, line in enumerate(route_text.splitlines(), 1) if line.strip()}
    if lines != {r.line for r in result.routes}:
        raise ValueError("Invalid flight route references")
    for route in result.routes:
        expected = "unknown"
        if route.start or route.end:
            if not route.start or not route.end or route.end <= route.start:
                raise ValueError("Invalid route interval")
            overlaps = route.end > data.prediction.issued and route.start <= data.prediction.valid_until
            expected = "overlaps" if overlaps else "outside"
        if route.window_overlap != expected:
            raise ValueError("Invalid route window overlap")
    bulletin_ids = set(range(len(notices.items))) if notices else set()
    sites, sunlit, regions = set(data.site_indices()), set(data.sunlit_indices()), set(data.sunlit_regions())
    for finding in result.findings:
        refs = finding.evidence
        if (not set(refs.profile_fields) <= fields or not set(refs.asset_ids) <= ids
                or not set(refs.site_indices) <= sites
                or not set(refs.sunlit_site_indices) <= sunlit
                or not set(refs.sunlit_region_indices) <= regions
                or not set(refs.route_lines) <= lines or not set(refs.bulletin_indices) <= bulletin_ids):
            raise ValueError("Invalid finding evidence reference")
        if finding.implication and finding.level != "potential_relevance":
            raise ValueError("Unsupported implication")
        for observation in refs.scale_observations:
            if not data.context.readings or data.observation(observation.scale) != observation:
                raise ValueError("Invalid NOAA evidence")
        if finding.level == "potential_relevance":
            if finding.topic == "hf_radio":
                if data.exposure.hf_dependency != "yes" or not refs.sunlit_site_indices:
                    raise ValueError("Missing HF exposure evidence")
            else:
                required = {"flight_radiation": "S", "spacecraft_electronics": "S", "grid_induction": "G"}
                if not any(s.scale == required.get(finding.topic) and s.value > 0 for s in refs.scale_observations):
                    raise ValueError("Missing supporting scale observation")
