"""Select one analyzer, then project its findings onto the Task 3 summary."""
from .findings import BusinessAssessment, Inputs
from .infrastructure import power, satellites
from .radio import aviation, telecommunications


ANALYZERS = {
    "telecommunications": telecommunications,
    "aviation": aviation,
    "satellite_operations": satellites,
    "power_infrastructure": power,
}


def assess_industry(data: Inputs) -> BusinessAssessment:
    profile = data.profile
    result = ANALYZERS[profile.industry](data)

    result.potential_impacts = list(dict.fromkeys(f.implication for f in result.findings if f.implication))
    for field in ("monitoring", "preventive_considerations", "missing_information", "limitations"):
        values = (value for finding in result.findings for value in getattr(finding, field))
        setattr(result, field, list(dict.fromkeys(values)))

    if not profile.operating_regions:
        result.missing_information.append("Operating regions")
    if not profile.assets:
        result.missing_information.append("Asset inventory")
    if not data.context.readings:
        result.missing_information.append("Current NOAA R, S and G observations")

    # Profile text can direct a review but cannot establish an observed effect.
    if profile.critical_services:
        result.preventive_considerations.append("Check the continuity procedures for the declared critical services.")
    if profile.critical_infrastructure:
        result.preventive_considerations.append("Verify which listed infrastructure supports the dependencies under review.")
    if profile.dependencies:
        result.monitoring.append("Check operational notices from the specified external dependencies.")
    if profile.primary_concerns:
        result.preventive_considerations.append("Compare the stated operational concerns with local service telemetry before acting.")
    if not result.monitoring:
        result.monitoring.append("Monitor local service status and official notices for the operating regions.")
    if not result.preventive_considerations:
        result.preventive_considerations.append("Verify the listed dependencies and local continuity procedures.")
    return result
