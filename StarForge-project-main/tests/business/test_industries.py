"""Compare industry rules with identical forecast and observation fixtures."""
from datetime import datetime, timedelta, timezone

import pytest
from pydantic import TypeAdapter

from heliosentry.business.evidence import Prediction, Readings, ScaleContext, Source
from heliosentry.business.exposure import evaluate
from heliosentry.business.findings import Inputs
from heliosentry.business.profiles import Profile
from heliosentry.business.rules import assess_industry

ISSUE = datetime(2024, 6, 21, 12, tzinfo=timezone.utc)
SOURCE = Source(source="NOAA SWPC", url="https://example.test", status="current", origin="network",
                observed=ISSUE - timedelta(minutes=3), expires_at=ISSUE + timedelta(minutes=10))
PREDICTION = Prediction(probability=0.99, issued=ISSUE, valid_until=ISSUE + timedelta(days=1), horizon_h=24,
                        flux_class="X9", stale=False, sources={"xrays": SOURCE})
SITE = {"label": "North", "latitude": 60, "longitude": 0}
PROFILE = TypeAdapter(Profile)


def analyze(industry, inputs, scales=None, **details):
    profile = PROFILE.validate_python(dict(display_name="Test", industry=industry, industry_inputs=inputs, **details))
    context = ScaleContext()
    if scales is not None:
        context = ScaleContext(meta=SOURCE, readings=Readings(**({"R": 0, "S": 0, "G": 0} | scales)), status="current")
    return assess_industry(Inputs(profile, PREDICTION, evaluate(profile, PREDICTION), context))


def finding(assessment, topic):
    return next(f for f in assessment.findings if f.topic == topic)


def test_network_dependencies_and_site_matching():
    sites = [SITE, {"label": "South", "latitude": -89, "longitude": 5}, {"label": "West"}]
    result = analyze("telecommunications", {"hf_radio": "yes", "satellite_communications": "yes",
                     "gnss_timing": "no"}, {"R": 2, "G": 1}, locations=sites,
                     operating_regions=["West", "NORTH", "South"], assets=[{"name": "Cell tower"}])
    hf = finding(result, "hf_radio")
    assert hf.evidence.site_indices == [0, 1] and hf.evidence.sunlit_site_indices == [0]
    assert hf.evidence.sunlit_region_indices == [1]
    assert hf.evidence.scale_observations[0].relative_to_issue == "before_issue"
    assert hf.implication and any("location 3" in gap for gap in hf.missing_information)
    assert not finding(result, "gnss_timing").monitoring
    backhaul = finding(result, "satellite_backhaul")
    assert backhaul.monitoring and backhaul.level == "insufficient_information" and not backhaul.implication
    cellular = finding(result, "terrestrial_network")
    assert cellular.evidence.asset_ids == [result.asset_review[0].asset_id]
    assert not cellular.implication


@pytest.mark.parametrize("hf,level", [("no", "limited_relevance"), ("unknown", "insufficient_information"),
                                      ("yes", "insufficient_information")])
def test_no_unsupported_exposure_or_backhaul_advice(hf, level):
    result = analyze("telecommunications", {"hf_radio": hf, "satellite_communications": "no"}, {"R": 5, "S": 5},
                     operating_regions=["North"])
    radio = finding(result, "hf_radio")
    assert radio.level == level and not radio.implication and not radio.evidence.sunlit_region_indices
    assert bool(radio.monitoring) == (hf == "yes")
    assert not finding(result, "satellite_backhaul").monitoring


@pytest.mark.parametrize("industry,key", [("aviation", "gnss_navigation"), ("telecommunications", "gnss_timing")])
def test_no_global_scale_or_flare_can_confirm_gnss_effects(industry, key):
    result = analyze(industry, {key: "yes"}, {"G": 5, "R": 5, "S": 5})
    gnss = finding(result, key)
    assert gnss.level == "insufficient_information" and not gnss.implication
    assert [s.scale for s in gnss.evidence.scale_observations] == ["G"]
    assert gnss.missing_information and gnss.monitoring
    assert not finding(analyze(industry, {key: "no"}), key).monitoring


def test_flight_timing_tags_and_particle_evidence():
    routes = ("Polar corridor | 2024-06-21T18:00+05:30/2024-06-21T20:00+05:30\n"
              "Local sector | 2024-06-21T09:00Z/2024-06-21T12:00Z\n"
              "North | 2024-06-21T14:00/2024-06-21T15:00")
    details = {"flight_routes": routes, "hf_communications": "yes"}
    result = analyze("aviation", details, {"S": 2}, locations=[SITE])
    assert [r.window_overlap for r in result.routes] == ["overlaps", "outside", "unknown"]
    assert result.routes[0].start == ISSUE + timedelta(minutes=30)
    assert result.routes[-1].start is None
    assert any("polar" in m for m in result.monitoring)
    radiation = finding(result, "flight_radiation")
    assert radiation.level == "potential_relevance" and radiation.implication
    assert radiation.evidence.route_lines == [1, 2, 3]
    assert radiation.evidence.scale_observations[0].scale == "S"
    for scales in (None, {"R": 5, "G": 5}):
        incomplete = finding(analyze("aviation", details, scales), "flight_radiation")
        assert not incomplete.implication and incomplete.level != "potential_relevance"


def test_outside_flight_and_unspecified_route_latitude():
    for route in ("High-latitude | 2024-06-23T10:00Z/2024-06-23T17:00Z", "Non-polar route"):
        result = analyze("aviation", {"flight_routes": route, "hf_communications": "yes"},
                         {"S": 4}, locations=[SITE])
        assert not any("polar" in m for m in result.monitoring)
        assert not finding(result, "flight_radiation").implication
        if result.routes[0].window_overlap == "outside":
            assert not finding(result, "hf_radio").implication


def test_per_spacecraft_gaps_and_no_cross_asset_inference():
    vehicles = [{"name":"First", "orbit_category":"LEO", "orbital_parameters":"Operator ephemeris"},
                {"name":"Second", "radiation_sensitivity":"See design notes"}]
    result = analyze("satellite_operations", {"communication_dependencies":"Ground link"}, {"S": 2}, assets=vehicles)
    first, second, links = result.findings
    assert first.level == "potential_relevance" and first.implication
    assert second.level == "insufficient_information" and not second.implication
    assert result.asset_review[0].missing_fields == ["radiation_sensitivity"]
    assert result.asset_review[1].missing_fields == ["orbit_category", "orbital_parameters"]
    assert [f.evidence.asset_ids[0] for f in (first, second)] == [a.asset_id for a in result.asset_review]
    assert links.monitoring and not links.implication
    for scales in (None, {"R": 5, "G": 5}):
        incomplete = analyze("satellite_operations", {}, scales, assets=vehicles)
        assert not incomplete.potential_impacts
        assert not finding(incomplete, "spacecraft_communications").monitoring


@pytest.mark.parametrize("scales,inputs,expected", [
    (None, {"transformer_information":"Transformer"}, False),
    ({"R":5, "S":5}, {"transmission_infrastructure":"Line"}, False),
    ({"G":3}, {}, False),
    ({"G":3}, {"transformer_information":"unknown", "transmission_infrastructure":"N/A"}, False),
    ({"G":3}, {"transformer_information":"Transformer"}, True),
    ({"G":3}, {"transmission_infrastructure":"Line"}, True),
])
def test_grid_requires_observation_area_and_infrastructure(scales, inputs, expected):
    result = analyze("power_infrastructure", inputs, scales, operating_regions=["Region"])
    grid = finding(result, "grid_induction")
    assert bool(grid.implication) == expected
    assert any("neutral-current" in m for m in grid.monitoring) == (expected and "transformer_information" in inputs)
    assert any("corridor" in m for m in grid.monitoring) == (expected and "transmission_infrastructure" in inputs)
    assert not analyze("power_infrastructure", inputs, scales).potential_impacts
