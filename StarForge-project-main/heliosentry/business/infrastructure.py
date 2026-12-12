"""Spacecraft and grid reviews use distinct, independently observed phenomena."""
from .findings import AssetReview, BusinessAssessment, Finding, Inputs, context_relevance, described


def satellites(data: Inputs) -> BusinessAssessment:
    profile = data.profile
    scale = data.context.readings.S if data.context.readings else None
    requirement = "an identified spacecraft with an orbit category"
    result = BusinessAssessment(relevance=context_relevance(
        "observed_radiation", scale, any(a.orbit_category for a in profile.assets), requirement))

    # Each spacecraft stands on its own. A complete record must not supply
    # missing orbital evidence for another vehicle in the same fleet.
    for asset in profile.assets or [None]:
        relevance = context_relevance("observed_radiation", scale, bool(asset and asset.orbit_category), requirement)
        finding = Finding(
            topic="spacecraft_electronics", dependency="Spacecraft electronics", level=relevance.level,
            reason=relevance.reason, evidence=data.evidence("assets", "critical_services", scales="S",
                                                           asset_ids=[asset.asset_id] if asset else []),
            limitations=["The global S scale cannot establish spacecraft dose, damage or equipment failure.",
                         "Electromagnetic flare radiation provides no measurement of local energetic particles."],
            missing_information=["Orbit-resolved particle environment, shielding and telemetry"])
        if scale is None:
            finding.missing_information.append("Current NOAA solar radiation storm observation")
        if not asset:
            finding.missing_information.append("Spacecraft identifier and orbit category")
            finding.preventive_considerations.append("Identify the spacecraft and its orbit before assessing radiation relevance.")
            result.findings.append(finding)
            continue
        # The v1 inventory reports empty fields. A finding additionally flags
        # nonempty placeholders such as "unknown" as missing evidence.
        keys = ("orbit_category", "orbital_parameters", "radiation_sensitivity")
        gaps = [key for key in keys if not getattr(asset, key)]
        finding.missing_information.extend(key.replace("_", " ") for key in keys
                                           if not described(getattr(asset, key)))
        if relevance.level == "potential_relevance":
            finding.implication = "Energetic particles could upset susceptible electronics if they reach the spacecraft."
            finding.monitoring.append("Compare the observed radiation storm with onboard error counters and particle measurements.")
        finding.monitoring.append("Review official solar radiation storm reports and spacecraft health telemetry.")
        check = ("Check supplied orbital parameters against the current ephemeris." if described(asset.orbital_parameters)
                 else "Obtain current orbital parameters for comparison with particle measurements.")
        if described(asset.radiation_sensitivity):
            check += " Verify reported sensitivity against engineering limits."
        if asset.orbit_category == "GEO":
            check += " Check the longitude and time coverage of geostationary observations."
        elif asset.orbit_category in {"LEO", "MEO", "HEO"}:
            check += " Match telemetry to time-tagged orbital passes."
        finding.preventive_considerations.append(check)
        result.asset_review.append(AssetReview(asset_id=asset.asset_id, consideration=check, missing_fields=gaps))
        result.findings.append(finding)

    links = described(profile.industry_inputs.communication_dependencies)
    communication = Finding(
        topic="spacecraft_communications", dependency="Spacecraft communications",
        evidence=data.evidence("industry_inputs.communication_dependencies", "dependencies", "critical_services",
                               scales="G" if links else ""),
        reason="The specified links lack operational measurements." if links else "Communication requirements are unspecified.",
        limitations=["An observed geomagnetic disturbance cannot establish ground or space segment failure."])
    if links:
        communication.missing_information.append("Time-aligned link quality and ground-station status")
        communication.monitoring.append("Compare reported communications dependencies with ground-station and spacecraft link logs.")
        if profile.critical_services:
            communication.preventive_considerations.append("Review service requirements against verified contact availability.")
    else:
        communication.missing_information.append("Spacecraft communication dependencies")
    result.findings.append(communication)
    return result


def power(data: Inputs) -> BusinessAssessment:
    profile = data.profile
    grid = profile.industry_inputs
    scale = data.context.readings.G if data.context.readings else None
    area = any(map(described, profile.operating_regions)) or bool(data.site_indices())
    lines = described(grid.transmission_infrastructure)
    transformers = described(grid.transformer_information)
    interconnections = described(grid.grid_dependencies)
    relevance = context_relevance("observed_geomagnetic", scale, area and (lines or transformers),
                                  "a grid area and transmission or transformer details")
    result = BusinessAssessment(relevance=relevance)
    notices = data.context.geomagnetic_bulletins
    indices = list(range(len(notices.items))) if notices and notices.status == "current" else []
    induction = Finding(
        topic="grid_induction", dependency="Transmission and transformer monitoring",
        level=relevance.level, reason=relevance.reason,
        evidence=data.evidence("industry_inputs.transmission_infrastructure", "industry_inputs.transformer_information",
                               "operating_regions", "locations", "assets", scales="G", bulletin_indices=indices,
                               site_indices=data.site_indices(), asset_ids=[a.asset_id for a in profile.assets]),
        limitations=["The flare forecast and planetary G scale cannot establish local induced current, damage or outages.",
                     "Bulletin issue history cannot establish whether a warning remains in effect."],
        missing_information=["Local magnetic field changes, ground conductivity, grid topology and current measurements"],
        monitoring=["Review official NOAA geomagnetic watches, warnings and alerts for the operating areas."])
    if not area:
        induction.missing_information.append("Grid region or site coordinates")
    if scale is None:
        induction.missing_information.append("Current geomagnetic observation")
    if not notices or notices.status != "current":
        induction.missing_information.append("Current NOAA bulletin feed")
    elif indices:
        induction.monitoring.append("Verify the issued geomagnetic bulletins against official validity and cancellation updates.")
    else:
        induction.limitations.append("No geomagnetic title appears in the limited bulletin sample. Other notices may exist.")
    if not lines:
        induction.missing_information.append("Transmission infrastructure")
    if not transformers:
        induction.missing_information.append("Transformer information")
    if relevance.level == "potential_relevance":
        induction.implication = "Geomagnetic field changes may induce currents in connected conductors under local grid conditions."
        induction.monitoring.append("Compare regional magnetometer measurements with the observed geomagnetic activity.")
        if lines:
            induction.monitoring.append("Review local geoelectric field observations along the specified transmission corridors.")
        if transformers:
            induction.monitoring.append("Check available transformer neutral-current and condition measurements.")
    induction.preventive_considerations.append("Review the existing internal grid monitoring and escalation procedures.")
    result.findings.append(induction)

    dependencies = Finding(
        topic="grid_dependencies", dependency="Grid interconnections and external services",
        reason="Interconnections need independent operator information." if interconnections
               else "Grid interdependencies are unspecified.",
        evidence=data.evidence("industry_inputs.grid_dependencies", "critical_infrastructure"),
        limitations=["No propagation of disruption between networks can be established."])
    if interconnections:
        dependencies.missing_information.append("Current status of the declared interconnections")
        dependencies.monitoring.append("Review operating notices for the declared grid dependencies.")
    else:
        dependencies.missing_information.append("Grid dependencies")
    result.findings.append(dependencies)
    for asset in profile.assets:
        result.asset_review.append(AssetReview(asset_id=asset.asset_id, missing_fields=[],
                                               consideration="Verify grid connections and local monitoring coverage."))
    return result
