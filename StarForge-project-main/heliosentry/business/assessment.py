"""Compose the three layers from a single forecast and an immutable profile revision."""
from typing import Literal
from uuid import uuid4

from pydantic import Field, TypeAdapter, UUID4, ValidationError, model_validator

from .. import feeds
from . import storage
from .evidence import (ForecastError, Prediction, ScaleContext, Timestamp, read_geomagnetic_bulletins,
                       read_prediction, read_scales)
from .exposure import PhysicalExposure, evaluate
from .findings import BusinessAssessment, Inputs, validate_findings
from .profiles import Fields, Power, Profile
from .rules import assess_industry

_PROFILE = TypeAdapter(Profile)


class Assessment(Fields):
    rules_version: Literal["1", "2"]
    assessment_id: UUID4
    organization_id: UUID4
    profile_id: UUID4
    profile_revision: int = Field(ge=1)
    assessed_at: Timestamp
    prediction_reference: str
    prediction: Prediction
    business_context: Profile
    physical_exposure: PhysicalExposure
    scientific_context: ScaleContext
    business_assessment: BusinessAssessment
    limitations: list[str]

    @model_validator(mode="after")
    def check_evidence(self):
        if self.prediction_reference != self.prediction.reference():
            raise ValueError("Forecast reference mismatch")
        self.prediction.check_current(self.assessed_at)
        context = self.scientific_context
        if ((context.status == "current") != (context.readings is not None)
                or (context.readings and (not context.meta or context.meta.status != "current"
                    or not context.meta.observed or not context.meta.expires_at
                    or not context.meta.observed <= self.assessed_at < context.meta.expires_at))):
            raise ValueError("Invalid scientific context")
        if ([a.asset_id for a in self.business_assessment.asset_review] !=
                [a.asset_id for a in self.business_context.assets]):
            raise ValueError("Asset reference mismatch")
        if any(site.location_index != index or site.label != location.label
               or bool(site.sampling) != (location.latitude is not None)
               for index, (site, location) in enumerate(zip(self.physical_exposure.sites,
                                                             self.business_context.locations, strict=True))):
            raise ValueError("Site evidence does not match the saved profile")
        if self.rules_version == "2":
            if self.business_assessment.potential_impacts != list(dict.fromkeys(
                    f.implication for f in self.business_assessment.findings if f.implication)):
                raise ValueError("Conditional effects do not match the findings")
            validate_findings(Inputs(self.business_context, self.prediction, self.physical_exposure, context),
                              self.business_assessment, self.assessed_at)
        return self


def generate(owner, organization_id, provider):
    # Authorize before touching providers. Do not hold a DB lock across network I/O.
    record = storage.get(owner, organization_id)
    try:
        profile = _PROFILE.validate_python(record["profile"])
    except ValidationError as exc:
        raise storage.InvalidProfile() from exc
    prediction = read_prediction(provider)
    prediction.check_inputs(feeds.now())
    bulletins = read_geomagnetic_bulletins(feeds.now) if isinstance(profile, Power) else None
    context = read_scales(feeds.now)
    assessed_at = feeds.now()
    # The Assessment validator rechecks the forecast after the optional SWPC read.
    if context.readings and context.meta.expires_at <= assessed_at:
        context = ScaleContext(status="delayed", meta=context.meta)
    if bulletins and bulletins.status == "current" and bulletins.meta.expires_at <= assessed_at:
        bulletins = bulletins.model_copy(update={"status": "delayed", "items": []})
    context.geomagnetic_bulletins = bulletins
    exposure = evaluate(profile, prediction)
    assessment = Assessment(
        rules_version="2", assessment_id=uuid4(), organization_id=record["organization_id"],
        profile_id=record["profile_id"], profile_revision=record["revision"],
        assessed_at=assessed_at, prediction_reference=prediction.reference(),
        prediction=prediction, business_context=profile, physical_exposure=exposure,
        scientific_context=context, business_assessment=assess_industry(Inputs(profile, prediction, exposure, context)),
        limitations=[
            "The probability refers only to the flare target. Business relevance describes monitoring needs.",
            "The forecast supplies neither an exact flare class nor a time of occurrence.",
            "Solar flares, CMEs, energetic particle events and geomagnetic storms are distinct. Only flares are forecast here.",
            "GOES flux_class and recent flare peaks describe observations. NOAA R, S and G are separate context at assessment time.",
            "Site samples approximate ground illumination. Sample counts are not event probabilities.",
            "User-provided descriptions and concerns are unverified. No disruption or damage is confirmed.",
        ])
    storage.save_assessment(owner, assessment)
    return assessment


def retrieve(owner, organization_id, assessment_id=None):
    return validated(storage.read_assessment(owner, organization_id, assessment_id))


def validated(saved):
    try:
        return Assessment.model_validate(saved)
    except ForecastError as exc:
        raise ValueError("Invalid historical assessment") from exc


def history(owner, organization_id, offset, limit):
    rows = storage.history(owner, organization_id, offset, limit)
    items = []
    for row in rows[:limit]:
        status = row.pop("report_status")
        a = validated(row)
        items.append(dict(assessment_id=a.assessment_id, assessed_at=feeds.iso(a.assessed_at), profile_revision=a.profile_revision,
                          industry=a.business_context.industry, rules_version=a.rules_version,
                          prediction_reference=a.prediction_reference, issued=feeds.iso(a.prediction.issued),
                          horizon_h=a.prediction.horizon_h, probability=a.prediction.probability,
                          relevance=a.business_assessment.relevance, report_status=status))
    return {"organization_id": organization_id, "items": items, "more": len(rows) > limit}
