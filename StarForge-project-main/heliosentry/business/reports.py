"""Versioned reports assembled from a validated, saved assessment only."""
from datetime import datetime
from decimal import Decimal
from threading import Lock
from typing import Literal
from uuid import uuid4

from pydantic import Field, UUID4, model_validator

from .. import feeds
from . import assessment, report_llm, storage
from .assessment import Assessment
from .evidence import GeomagneticBulletins, Prediction, ScaleContext, Timestamp
from .exposure import PhysicalExposure
from .findings import AssetReview, Finding, Relevance, RouteReview
from .profiles import Fields
from .report_llm import ErrorCode, Plan, check_plan, choices_for, fallback_plan

Status = Literal["ai_generated", "deterministic_fallback"]
ERRORS = {
    "disabled": "Local AI reporting is disabled.",
    "configuration_error": "Local AI reporting is not configured correctly.",
    "provider_unavailable": "The local language model was unavailable.",
    "timeout": "The local language model did not respond in time.",
    "invalid_response": "The generated briefing did not pass validation.",
}


class Metadata(Fields):
    report_id: UUID4
    assessment_id: UUID4
    revision: int = Field(ge=1)
    report_generated_at: Timestamp
    generation_status: Status
    provider: Literal["ollama"] | None
    model: str | None
    attempts: int = Field(ge=0, le=2)
    error_code: ErrorCode | None
    format_version: Literal[1]

    @model_validator(mode="after")
    def check_status(self):
        if (self.generation_status == "ai_generated") != (self.error_code is None):
            raise ValueError("Report status mismatch")
        attempted = self.error_code not in {"disabled", "configuration_error"}
        if any(bool(value) != attempted for value in (self.attempts, self.provider, self.model)):
            raise ValueError("Provider metadata mismatch")
        return self


class Record(Metadata):
    plan: Plan


class BulletinReference(Fields):
    product: str
    issued: Timestamp


class BulletinSources(GeomagneticBulletins):
    # Keep source order and timestamps so finding indices still resolve.
    # Raw third-party headlines stay in the underlying assessment.
    items: list[BulletinReference]


class Observations(ScaleContext):
    geomagnetic_bulletins: BulletinSources | None = None


class SolarActivity(Fields):
    summary: str
    forecast: Prediction
    forecast_window_at_generation: Literal["expired", "within_window"]
    observations: Observations


class IndustryImplications(Fields):
    relevance: Relevance
    operating_regions: list[str]
    findings: list[Finding]
    routes: list[RouteReview]
    conditional_effects: list[str]


class ReportAsset(AssetReview):
    name: str
    orbit_category: str | None
    finding_indices: list[int]


class Assets(Fields):
    explanation: str
    inventory: list[ReportAsset]
    dependencies_reviewed: list[str]


class Uncertainty(Fields):
    freshness: list[str]
    missing_information: list[str]
    limitations: list[str]


class Provenance(Fields):
    assessment_source: str
    assessed_at: Timestamp
    profile_revision: int
    rules_version: str
    summary_references: list[str]
    monitoring_references: list[str]
    precaution_references: list[str]
    source_note: str


class Report(Metadata):
    organization_id: UUID4
    organization_name: str
    industry: str
    prediction_reference: str
    generation_note: str
    executive_summary: str
    solar_activity: SolarActivity
    physical_exposure: PhysicalExposure
    industry_implications: IndustryImplications
    affected_assets: Assets
    monitoring_actions: list[str]
    precautionary_considerations: list[str]
    uncertainty_and_limitations: Uncertainty
    evidence_and_sources: Provenance


def _solar(a: Assessment, generated_at: datetime):
    p, context = a.prediction, a.scientific_context
    expired = generated_at >= p.valid_until
    # Only presentation uses a percent. The original probability travels unchanged.
    display = Decimal(str(p.probability)) * 100
    percent = f"{display:.2f}".rstrip("0").rstrip(".")
    if Decimal(percent) != display:
        percent = "under 0.01" if percent == "0" else "over 99.99" if percent == "100" else "about " + percent
    forecast = (f"The {p.issued:%Y-%m-%d %H:%M UTC} forecast put the chance of at least one "
                f"M-class or stronger flare peaking in the following {p.horizon_h} hours at {percent}%.")
    if expired:
        forecast += " This forecast window had closed when the report was generated."
    level = (f"The observed GOES X-ray level at issue was {p.flux_class}."
             if p.flux_class else "No observed X-ray class was supplied.")
    observed = level
    explanation = ("The percentage applies to the solar event alone. Its exact time and class are unknown. "
                   "Business disruption, a CME, a particle event or a geomagnetic storm cannot be predicted from it.")
    if context.readings:
        r = context.readings
        observed += (f" NOAA scale readings at {context.meta.observed:%Y-%m-%d %H:%M UTC} were "
                     f"R{r.R} (radio blackouts), S{r.S} (solar radiation storms) and G{r.G} (geomagnetic storms).")
    sources = Observations.model_validate(context.model_dump(
        exclude={"geomagnetic_bulletins": {"items": {"__all__": {"title"}}}}))
    summary = SolarActivity(summary=" ".join([forecast, observed, explanation]), forecast=p,
                            forecast_window_at_generation="expired" if expired else "within_window",
                            observations=sources)
    return summary, f"{level} {forecast}"


def _uncertainty(a, generated_at):
    business, context = a.business_assessment, a.scientific_context
    freshness = [f"Conditions are from the assessment at {a.assessed_at:%Y-%m-%d %H:%M UTC}. "
                 "Report generation does not refresh observations or run the forecast."]
    if generated_at >= a.prediction.valid_until:
        freshness.append("Historical forecast. Check the latest forecast before using this report.")
    for key, meta in a.prediction.sources.items():
        if meta.expires_at and meta.expires_at <= generated_at:
            freshness.append(f"The {key} input had passed its freshness deadline by report generation.")
    for label, source in (("NOAA scales", context), ("NOAA geomagnetic bulletins", context.geomagnetic_bulletins)):
        if source is None:
            continue
        if source.status != "current":
            freshness.append(f"{label} were {source.status} at assessment time.")
        elif source.meta and source.meta.expires_at and source.meta.expires_at <= generated_at:
            freshness.append(f"{label} were current at assessment time but had expired by report generation.")
    missing = [*a.physical_exposure.missing_information, *business.missing_information]
    return Uncertainty(freshness=freshness, missing_information=list(dict.fromkeys(missing)),
                       limitations=list(dict.fromkeys([*a.limitations, *business.limitations])))


def _assets(a):
    business = a.business_assessment
    inventory = []
    for asset, review in zip(a.business_context.assets, business.asset_review, strict=True):
        links = [i for i, f in enumerate(business.findings) if asset.asset_id in f.evidence.asset_ids]
        inventory.append(ReportAsset(**review.model_dump(), name=asset.name,
                                     orbit_category=getattr(asset, "orbit_category", None), finding_indices=links))
    explanation = ("The inventory links reported assets to findings for review. Exposure and damage remain unconfirmed. "
                   "An empty finding list means no asset-specific relationship was established."
                   if inventory else "No assets were supplied. Asset-level exposure cannot be established.")
    return Assets(explanation=explanation, inventory=inventory,
                  dependencies_reviewed=list(dict.fromkeys(f.dependency for f in business.findings)))


def render_v1(a: Assessment, record: Record) -> Report:
    """Resolve approved sentence references only. No live sources or model calls."""
    if a.assessment_id != record.assessment_id:
        raise ValueError("Assessment mismatch")
    choices = choices_for(a)
    plan = record.plan
    check_plan(plan, choices)
    if record.generation_status == "deterministic_fallback" and plan != fallback_plan(choices):
        raise ValueError("Fallback content mismatch")
    selected = [choices[k][v] for k, v in plan.model_dump().items() if v]
    solar, forecast = _solar(a, record.report_generated_at)
    business = a.business_assessment
    sentences = [business.relevance.reason, *(item.text for item in selected)]
    summary = forecast + " This probability describes solar activity alone.\n\n" + " ".join(dict.fromkeys(sentences))

    def prioritize(key):
        items = choices[key]
        order = sorted(items, key=lambda i: i != getattr(plan, key))
        return [items[i].text for i in order], [items[i].reference for i in order]

    monitoring, monitoring_refs = prioritize("monitoring")
    precautions, precaution_refs = prioritize("precaution")
    provenance = Provenance(
        assessment_source=f"/api/business/v1/organizations/{a.organization_id}/assessments/{a.assessment_id}",
        assessed_at=a.assessed_at, profile_revision=a.profile_revision, rules_version=a.rules_version,
        summary_references=["/prediction", "/business_assessment/relevance", *[s.reference for s in selected],
                            "/limitations"],
        monitoring_references=monitoring_refs, precaution_references=precaution_refs,
        source_note="References point into the saved assessment. See solar_activity.forecast.sources for model "
                    "inputs, solar_activity.observations for NOAA data and physical_exposure.method_source "
                    "for solar geometry. Profile labels are user supplied. Report wording supplies no new evidence.")
    note = ("AI-generated extractive briefing. Local Ollama selected the summary and lead actions from approved findings."
            if record.generation_status == "ai_generated" else
            "Deterministic report from the saved assessment. " + ERRORS[record.error_code])
    return Report(
        **record.model_dump(exclude={"plan"}), organization_id=a.organization_id,
        organization_name=a.business_context.display_name, industry=a.business_context.industry,
        prediction_reference=a.prediction_reference, generation_note=note, executive_summary=summary,
        solar_activity=solar, physical_exposure=a.physical_exposure,
        industry_implications=IndustryImplications(relevance=business.relevance,
                                                  operating_regions=a.business_context.operating_regions,
                                                  findings=business.findings,
                                                  routes=business.routes, conditional_effects=business.potential_impacts),
        affected_assets=_assets(a), monitoring_actions=monitoring, precautionary_considerations=precautions,
        uncertainty_and_limitations=_uncertainty(a, record.report_generated_at), evidence_and_sources=provenance)


# Do not hold a SQLite write lock during inference. The DB revision check also
# protects against concurrent writers running in another worker.
_active = set()
_lock = Lock()


def generate(owner, org_id, assessment_id, regenerate=False):
    saved = assessment.retrieve(owner, org_id, assessment_id)
    with _lock:
        if assessment_id in _active:
            raise storage.Conflict("Report generation is already in progress.")
        _active.add(assessment_id)
    try:
        latest = storage.read_report(owner, org_id, assessment_id)
        if latest and not regenerate:
            return render_v1(saved, Record.model_validate(latest))
        if regenerate and not latest:
            raise storage.MissingReport()
        result = report_llm.compose(saved.business_context.industry, choices_for(saved))
        record = Record(
            report_id=uuid4(), assessment_id=saved.assessment_id, format_version=1,
            revision=latest["revision"] + 1 if latest else 1, report_generated_at=feeds.now(),
            generation_status="deterministic_fallback" if result.error else "ai_generated",
            provider="ollama" if result.attempts else None, model=result.model,
            attempts=result.attempts, error_code=result.error, plan=result.plan)
        report = render_v1(saved, record)
        storage.save_report(owner, org_id, record.model_dump(mode="json"))
        return report
    finally:
        with _lock:
            _active.discard(assessment_id)


def retrieve(owner, org_id, assessment_id, report_id=None):
    saved = assessment.retrieve(owner, org_id, assessment_id)
    row = storage.read_report(owner, org_id, assessment_id, report_id)
    if not row:
        raise storage.MissingReport()
    return render_v1(saved, Record.model_validate(row))


class GenerationStatus(Fields):
    assessment_id: UUID4
    generation_status: Literal["not_generated", "generating", "ai_generated", "deterministic_fallback"]
    latest: Metadata | None
    message: str | None


def status(owner, org_id, assessment_id):
    saved = assessment.retrieve(owner, org_id, assessment_id)
    row = storage.read_report(owner, org_id, assessment_id)
    latest = Metadata.model_validate({k: v for k, v in row.items() if k != "plan"}) if row else None
    with _lock:
        running = assessment_id in _active
    state = "generating" if running else latest.generation_status if latest else "not_generated"
    return GenerationStatus(assessment_id=saved.assessment_id, generation_status=state, latest=latest,
                            message=ERRORS.get(latest.error_code) if latest else None)
