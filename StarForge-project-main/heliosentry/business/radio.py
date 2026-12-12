"""Telecom and air operations share propagation physics, not operating assumptions."""
from datetime import datetime, timezone
import re

from .findings import AssetReview, BusinessAssessment, Finding, Inputs, Relevance, RouteReview, described
from .profiles import Aviation


def _routes(data):
    # Preserve original text in the profile. Only an explicit ISO interval and
    # an explicit leading descriptor are machine-readable. Never geocode prose.
    reviews = []
    for line, raw in enumerate((data.profile.industry_inputs.flight_routes or "").splitlines(), 1):
        if not raw.strip():
            continue
        tag = re.match(r"^\s*\[?(polar|high[- ]latitude)\b", raw, re.I)
        hint = "unknown" if not tag else "polar" if tag[1].lower() == "polar" else "high_latitude"
        review = RouteReview(line=line, latitude_hint=hint)
        interval = raw.split("|")[-1].strip()
        if interval.count("/") == 1:
            try:
                start, end = [datetime.fromisoformat(t.strip()) for t in interval.split("/")]
                if start.utcoffset() is not None and end.utcoffset() is not None and start < end:
                    review.start, review.end = start.astimezone(timezone.utc), end.astimezone(timezone.utc)
                    overlaps = end > data.prediction.issued and start <= data.prediction.valid_until
                    review.window_overlap = "overlaps" if overlaps else "outside"
            except (ValueError, OverflowError):
                pass
        reviews.append(review)
    return reviews


def _hf_relevance(data, routes):
    def result(level, reason):
        return Relevance(level=level, basis="hf_daylight", reason=reason)

    exposure = data.exposure
    if exposure.hf_dependency == "no":
        return result("limited_relevance", "The profile explicitly excludes HF use.")
    if exposure.hf_dependency != "yes":
        return result("insufficient_information", "HF use is unspecified or unknown.")
    if routes and all(r.window_overlap == "outside" for r in routes):
        return result("limited_relevance", "All listed flight intervals fall outside the forecast window.")
    if data.sunlit_indices():
        return result("potential_relevance", "HF use is declared and at least one site has daylight samples. "
                      "Actual path and event overlap remain unknown.")
    if not exposure.sites or any(not s.sampling or s.sampling.near_horizon_samples for s in exposure.sites):
        return result("insufficient_information", "Missing sites or near-horizon samples leave daylight unresolved.")
    return result("limited_relevance", "All supplied sites sampled at night. Other parts of the path may be sunlit.")


def _hf(data, routes, relevance):
    air = isinstance(data.profile, Aviation)
    field = "industry_inputs.hf_communications" if air else "industry_inputs.hf_radio"
    declared = data.exposure.hf_dependency
    eligible = [r for r in routes if r.window_overlap != "outside"]
    review = declared == "yes" and (not routes or bool(eligible))
    fields = [field, "locations", "operating_regions"]
    if air:
        fields.append("industry_inputs.flight_routes")
    finding = Finding(
        topic="hf_radio", dependency="Flight HF communications" if air else "Network HF radio",
        level=relevance.level, reason=relevance.reason,
        evidence=data.evidence(*fields, scales="R" if review else "", uses_forecast_window=True,
                               site_indices=data.site_indices(), route_lines=[r.line for r in routes],
                               sunlit_site_indices=data.sunlit_indices() if review else [],
                               sunlit_region_indices=data.sunlit_regions() if review else []),
        limitations=["Daylight at a ground site cannot establish illumination of an HF path or actual radio loss."])
    if declared == "unknown":
        finding.missing_information.append("HF dependency")
        finding.preventive_considerations.append("Confirm whether essential services use HF radio.")
    if not review:
        return finding

    finding.missing_information.extend(data.exposure.missing_information)
    if not data.context.readings:
        finding.missing_information.append("Current NOAA radio blackout observation")
    if relevance.level == "potential_relevance":
        finding.implication = "Flare X-rays could increase HF absorption if the signal path is sunlit during the event."
    finding.monitoring.append("Check NOAA radio blackout reports against HF signal quality on the actual paths.")
    if data.context.readings and data.context.readings.R:
        finding.monitoring.append("Compare the NOAA R observation time with operational radio logs.")
    if air:
        finding.limitations.append("A scheduled interval does not supply aircraft positions along a route.")
        finding.missing_information.append("Timed flight waypoints and radio coverage")
        if any(r.latitude_hint != "unknown" for r in eligible):
            finding.monitoring.append("Review polar or high-latitude HF coverage and polar cap absorption advisories.")
    elif data.profile.operating_regions and not data.sunlit_regions():
        finding.missing_information.append("A verified link between operating regions and sunlit sites")
    finding.preventive_considerations.append("Review approved backup communication procedures.")
    return finding


def _gnss(data, key, function):
    use = getattr(data.profile.industry_inputs, key)
    reason = {"yes": "GNSS is declared. The available feeds lack local ionospheric and receiver observations.",
              "no": "The profile excludes this GNSS dependency."}
    finding = Finding(
        topic=key, dependency="GNSS " + function, reason=reason.get(use, "GNSS dependency is unknown."),
        evidence=data.evidence("industry_inputs." + key, scales="G" if use == "yes" else ""),
        limitations=["A planetary G reading cannot establish local GNSS errors or equipment failure."])
    if use == "no":
        finding.level = "limited_relevance"
    elif use == "yes":
        finding.missing_information.append("Time-matched GNSS performance and ionospheric data")
        finding.monitoring.append(f"Check GNSS {function} integrity and regional ionospheric observations.")
        if data.context.readings and data.context.readings.G:
            finding.monitoring.append(f"Compare the geomagnetic observation time with independent {function} diagnostics.")
    else:
        finding.missing_information.append(f"GNSS {function} dependency")
    return finding


def telecommunications(data: Inputs) -> BusinessAssessment:
    profile = data.profile
    relevance = _hf_relevance(data, [])
    result = BusinessAssessment(relevance=relevance, findings=[
        _hf(data, [], relevance), _gnss(data, "gnss_timing", "timing")])
    use = profile.industry_inputs.satellite_communications
    backhaul = Finding(
        topic="satellite_backhaul", dependency="Satellite communications",
        evidence=data.evidence("industry_inputs.satellite_communications", scales="GS" if use == "yes" else ""),
        reason="Use of satellite backhaul is unknown.",
        limitations=["Global space-weather observations cannot establish carrier availability or a link interruption."])
    if use == "yes":
        backhaul.reason = "The organization relies on satellite communications. Link-specific evidence is missing."
        backhaul.missing_information.append("Satellite provider status, link frequencies and measured link quality")
        backhaul.monitoring.append("Check carrier advisories against satellite backhaul telemetry.")
        if data.context.readings and (data.context.readings.G or data.context.readings.S):
            backhaul.monitoring.append("Compare the independent NOAA observation time with provider reports.")
    elif use == "no":
        backhaul.level = "limited_relevance"
        backhaul.reason = "The organization excludes satellite communications."
    else:
        backhaul.missing_information.append("Satellite communications dependency")
    result.findings.append(backhaul)

    network = Finding(
        topic="terrestrial_network", dependency="Terrestrial service continuity",
        reason="Network assets need an explicit mapping to timing, backhaul and radio services.",
        evidence=data.evidence("assets", "critical_infrastructure", "dependencies",
                               asset_ids=[a.asset_id for a in profile.assets]),
        missing_information=["Per-asset dependency mapping and local equipment status"],
        limitations=["The flare forecast does not establish cellular tower failure or network-wide outages."])
    if profile.assets or profile.critical_infrastructure:
        network.monitoring.append("Compare terrestrial site alarms with the status of each site's actual upstream services.")
    for asset in profile.assets:
        result.asset_review.append(AssetReview(asset_id=asset.asset_id, missing_fields=[],
                                               consideration="Verify which links and clocks this asset actually uses."))
    result.findings.append(network)
    return result


def aviation(data: Inputs) -> BusinessAssessment:
    routes = _routes(data)
    relevance = _hf_relevance(data, routes)
    result = BusinessAssessment(relevance=relevance, routes=routes, findings=[
        _hf(data, routes, relevance), _gnss(data, "gnss_navigation", "navigation")])
    profile = data.profile
    scale = data.context.readings.S if data.context.readings else None
    eligible = [r for r in routes if r.window_overlap != "outside"]
    polar = any(r.latitude_hint != "unknown" for r in eligible)
    radiation = Finding(
        topic="flight_radiation", dependency="Aircraft operations and crew exposure",
        reason="A particle observation and relevant route information are required for radiation monitoring.",
        evidence=data.evidence("industry_inputs.flight_routes", "industry_inputs.operational_categories",
                               "assets", scales="S", uses_forecast_window=True,
                               route_lines=[r.line for r in routes], asset_ids=[a.asset_id for a in profile.assets]),
        missing_information=["Flight altitudes, timed waypoints and route-specific particle and dose measurements"],
        limitations=["A route description does not locate an aircraft. NOAA S is a global proton scale.",
                     "No dose, equipment failure, diversion or cancellation decision follows from this review."])
    if not routes:
        radiation.missing_information.append("Flight routes")
    if not routes or any(r.start is None for r in routes):
        radiation.missing_information.append("Flight times with UTC offsets")
    if scale is None:
        radiation.missing_information.append("Current solar particle information")
    elif routes and not eligible:
        radiation.level = "limited_relevance"
        radiation.reason = "All listed flights are scheduled outside this forecast window."
    elif polar and scale > 0:
        radiation.level = "potential_relevance"
        radiation.reason = f"A current S{scale} observation and a declared high-latitude route warrant separate review."
        radiation.implication = "Energetic particles may increase exposure at altitude if flight and particle conditions coincide."
        radiation.monitoring.append("Check solar proton reports for the named high-latitude operations.")
    elif polar:
        radiation.level = "limited_relevance"
        radiation.reason = "The current S reading is zero. Future particle conditions are unknown."
    elif eligible:
        radiation.missing_information.append("Route latitude information")
    if not described(profile.industry_inputs.operational_categories):
        radiation.missing_information.append("Aircraft or operational categories")
    else:
        radiation.preventive_considerations.append("Review applicable advisory procedures for the stated aircraft categories.")
    radiation.monitoring.append("Review official aviation space-weather advisories for the planned routes and flight times.")
    for asset in profile.assets:
        result.asset_review.append(AssetReview(asset_id=asset.asset_id, missing_fields=[],
                                               consideration="Verify the operational role and flight assignment."))
    result.findings.append(radiation)
    return result
