"""Read-only, reproducible examples. No database, feed, forecast or LLM calls."""
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import NAMESPACE_URL, UUID, uuid5

from pydantic import TypeAdapter

from .assessment import Assessment
from .evidence import GeomagneticBulletins, Prediction, ScaleContext
from .exposure import evaluate
from .findings import Inputs
from .profiles import Profile
from .report_llm import choices_for, fallback_plan
from .reports import Record, render_v1
from .rules import assess_industry

LABEL = "SIMULATED DEMONSTRATION DATA — NOT A LIVE FORECAST"
EXAMPLES = {
    "telecommunications": dict(
        display_name="Demo · Emberorbit Relay",
        operating_regions=["North Atlantic", "Northern Europe"],
        locations=[dict(label="Fictional north terminal", latitude=70.5, longitude=20.3)],
        critical_infrastructure="Illustrative rural relay network and satellite gateways",
        industry_inputs=dict(hf_radio="yes", satellite_communications="yes", gnss_timing="yes"),
        assets=[dict(name="Demo polar relay"), dict(name="Demo network clock")]),
    "aviation": dict(
        display_name="Demo · Cirrusquill Air",
        operating_regions=["North Pacific", "Alaska"],
        locations=[dict(label="Example dispatch office", latitude=61.1, longitude=-149.9)],
        industry_inputs=dict(hf_communications="yes", gnss_navigation="yes",
                             operational_categories="Illustrative long-haul passenger jets",
                             flight_routes="Polar corridor | 2025-06-21T16:00Z/2025-06-22T01:00Z\n"
                                           "High-latitude Pacific | 2025-06-21T15:00Z/2025-06-21T23:00Z"),
        assets=[dict(name="Demo widebody fleet")]),
    "satellite_operations": dict(
        display_name="Demo · Halowisp Orbital",
        operating_regions=["Southern Europe", "South Pacific"],
        locations=[dict(label="Example ground station", latitude=-35.4, longitude=149.1)],
        industry_inputs=dict(communication_dependencies="Illustrative S-band command and X-band downlink"),
        dependencies="Onboard particle counters and radiation monitoring telemetry",
        assets=[dict(name="Demo Wisp 01", orbit_category="LEO", orbital_parameters="Illustrative 540 km polar orbit",
                     radiation_sensitivity="Example electronics with onboard error counters"),
                dict(name="Demo Wisp 02", orbit_category="GEO", orbital_parameters="Illustrative 35,786 km equatorial orbit")]),
    "power_infrastructure": dict(
        display_name="Demo · Copperaurora Grid",
        operating_regions=["Northern Plains", "Great Lakes"],
        locations=[dict(label="Illustrative west yard", latitude=49.3, longitude=-106.2),
                   dict(label="Illustrative east yard", latitude=47.5, longitude=-89.2)],
        industry_inputs=dict(transmission_infrastructure="Example long-distance transmission corridors",
                             transformer_information="Illustrative grounded transformer banks",
                             grid_dependencies="Regional interties and transformer neutral monitoring"),
        assets=[dict(name="Demo intertie"), dict(name="Demo transformer group")]),
}


class ScenarioPrediction(Prediction):
    # A scenario never passes through the live provider. Do not invent GOES inputs.
    source: Literal["simulation"] = "simulation"

    def check_current(self, at):
        if (self.sources or self.model_run or self.flux_class or self.recent_flares or
                self.valid_until != self.issued + timedelta(hours=self.horizon_h)
                or not self.issued <= at < self.valid_until):
            raise ValueError("Invalid simulated window")


class Scenario(Assessment):
    prediction: ScenarioPrediction


def _id(key):
    # Stable UUIDs in a separate demonstration namespace, in the API's UUID4 format.
    return UUID(int=uuid5(NAMESPACE_URL, "heliosentry/demo/v1/" + key).int, version=4)


def workspace(industry):
    example = EXAMPLES[industry]
    assets = [asset | {"asset_id": _id(asset["name"])} for asset in example["assets"]]
    profile = TypeAdapter(Profile).validate_python(example | dict(
        industry=industry, assets=assets, description="Fictional organization. All locations and equipment are illustrative."))
    records = []
    for month, probability in [(12, 0.18), (6, 0.32)]:
        issued = datetime(2025, month, 21, 12, tzinfo=timezone.utc)
        forecast = ScenarioPrediction(issued=issued, valid_until=issued+timedelta(hours=24),
                                      horizon_h=24, probability=probability, stale=False, sources={})
        context = ScaleContext(geomagnetic_bulletins=GeomagneticBulletins() if industry=="power_infrastructure" else None)
        exposure = evaluate(profile, forecast)
        key = f"{industry}/{month}"
        a = Scenario(
            rules_version="2", assessment_id=_id(key), organization_id=_id(industry),
            profile_id=_id(industry+"/profile"), profile_revision=1, assessed_at=issued+timedelta(minutes=1),
            prediction_reference=forecast.reference(), prediction=forecast, business_context=profile,
            physical_exposure=exposure, scientific_context=context,
            business_assessment=assess_industry(Inputs(profile, forecast, exposure, context)),
            limitations=[LABEL, "No observations or actual model outputs were used. All times and probabilities are illustrative.",
                         "Site lighting is calculated for fictional locations. No event or operational impact is established."])
        record = Record(report_id=_id(key+"/report"), assessment_id=a.assessment_id, revision=1,
                        report_generated_at=issued+timedelta(minutes=2), generation_status="deterministic_fallback",
                        provider=None, model=None, attempts=0, error_code="disabled", format_version=1,
                        plan=fallback_plan(choices_for(a)))
        report = render_v1(a, record)
        report.generation_note = "Simulated demonstration. Deterministic fallback selected for reproducibility. No AI request was made."
        report.evidence_and_sources.assessment_source = f"Demo workspace / {key}"
        report.evidence_and_sources.source_note = "References point into this simulated assessment. No agency observations were used."
        records.append({"assessment": a.model_dump(mode="json") | {"simulated": True},
                        "report": report.model_dump(mode="json") | {"simulated": True}})
    return {"simulated": True, "label": LABEL, "records": records}
