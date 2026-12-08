"""Scientific Environmental Indicator Registry and Prototype Alert Benchmarks.

All indicators separate GHG emissions from local air pollutants and preserve
tank-to-wheel (TTW), upstream grid-adjusted, and regulatory boundary distinctions.
"""

from typing import Any, Dict, List, Optional

INDICATOR_REGISTRY: List[Dict[str, Any]] = [
    {
        "indicator_id": "IND-RD-CO2-TTW",
        "indicator_name": "Road Tailpipe CO2 Emissions (TTW)",
        "transport_domain": "road",
        "definition": (
            "Direct tailpipe carbon dioxide estimated from activity distance and "
            "vehicle/fuel factor. EV tailpipe CO2 is strictly 0."
        ),
        "methodology": "Deterministic activity_distance_km * factor_g_per_km (TTW)",
        "physical_unit": "g",
        "geographic_scope": "India Synthetic Road Corridors",
        "temporal_resolution": "Per trip / reporting period (YYYY-MM or YYYY-Qn)",
        "applicable_standards": ["CMVR Rule 125H context", "UNFCCC BTR ETF"],
        "validation_rules": [
            "distance_km >= 0",
            "source_dataset in {'synthetic', 'synthetic_prototype_v0.1'}",
            "electric vehicle tailpipe CO2 == 0",
        ],
        "known_limitations": (
            "Uses prototype synthetic factors; does not reflect live VAHAN fleet "
            "or real-world driving cycle telemetry."
        ),
        "methodology_version": "v1.0-2026",
        "synthetic_prototype_only": True,
    },
    {
        "indicator_id": "IND-RD-EV-GRID",
        "indicator_name": "EV Upstream Grid-Adjusted CO2 Emissions",
        "transport_domain": "road",
        "definition": (
            "Indirect electricity generation CO2 associated with EV charging; "
            "tracked separately and never labelled as tailpipe emissions."
        ),
        "methodology": "Deterministic electricity_kwh * grid_emission_factor_g_per_kwh",
        "physical_unit": "g CO2",
        "geographic_scope": "Regional / Grid Prototype Scope",
        "temporal_resolution": "Per charging session / reporting period",
        "applicable_standards": ["UNFCCC BTR Upstream Allocation"],
        "validation_rules": ["electricity_kwh >= 0", "grid_emission_factor_g_per_kwh >= 0"],
        "known_limitations": (
            "Requires user-supplied grid emission factor; not wired to live CEA dispatch feeds."
        ),
        "methodology_version": "v1.0-2026",
        "synthetic_prototype_only": True,
    },
    {
        "indicator_id": "IND-RD-LOCAL-NOX-PM",
        "indicator_name": "Road Local Air Pollutants (NOx, PM)",
        "transport_domain": "road",
        "definition": (
            "Nitrogen oxides (NOx) and particulate matter (PM) tailpipe estimates; "
            "tracked separately from CO2 and never combined into a single composite score."
        ),
        "methodology": "Deterministic activity_distance_km * pollutant_factor_g_per_km",
        "physical_unit": "g",
        "geographic_scope": "India Synthetic Road Corridors",
        "temporal_resolution": "Per trip / reporting period",
        "applicable_standards": ["CPCB Ambient Air Context (non-regulatory)"],
        "validation_rules": ["pollutant in {'NOx', 'PM'}", "distance_km >= 0"],
        "known_limitations": "Synthetic prototype factors only; not ambient sensor measurements.",
        "methodology_version": "v1.0-2026",
        "synthetic_prototype_only": True,
    },
    {
        "indicator_id": "IND-AV-CO2-OPS",
        "indicator_name": "Aviation Operational CO2 & Non-CO2 Estimate",
        "transport_domain": "aviation",
        "definition": (
            "Operational estimate for domestic vs. international flight distance across "
            "CO2, NOx, HC, and CO. Operational estimates are separate from CORSIA figures."
        ),
        "methodology": "Deterministic flight_distance_km * scope_factor_g_per_km",
        "physical_unit": "g",
        "geographic_scope": "Indian Airport Trunks (Synthetic)",
        "temporal_resolution": "Per flight leg / reporting period",
        "applicable_standards": ["ICAO CORSIA State-Pair Scope Distinction"],
        "validation_rules": ["flight_distance_km >= 0", "is_international boolean"],
        "known_limitations": (
            "Does not evaluate CORSIA state-pair exemptions or live DGCA flight telemetry."
        ),
        "methodology_version": "v1.0-2026",
        "synthetic_prototype_only": True,
    },
    {
        "indicator_id": "IND-MA-VOY-EMISSIONS",
        "indicator_name": "Maritime Voyage Emissions (CO2, SOx, NOx, PM)",
        "transport_domain": "maritime",
        "definition": (
            "Coastal vs. international voyage estimates keeping GHG (CO2) separate "
            "from SOx, NOx, and PM; distinct from IMO EEXI/CII regulatory ratings."
        ),
        "methodology": "Deterministic voyage_distance_km * lane_factor_g_per_km",
        "physical_unit": "g",
        "geographic_scope": "Indian Ports & Coastal Shipping Lanes (Synthetic)",
        "temporal_resolution": "Per voyage / reporting period",
        "applicable_standards": ["IMO MARPOL Annex VI / EEXI / CII Context"],
        "validation_rules": ["voyage_distance_km >= 0", "synthetic IMO IDs only"],
        "known_limitations": (
            "No live AIS or Port Community System feeds; synthetic port corridor approximations."
        ),
        "methodology_version": "v1.0-2026",
        "synthetic_prototype_only": True,
    },
]

DEFAULT_ALERT_RULES: List[Dict[str, Any]] = [
    {
        "id": "30000000-0000-4000-8000-000000000001",
        "rule_code": "PROTO-ROAD-CO2-TRIP",
        "indicator_id": "IND-RD-CO2-TTW",
        "transport_mode": "road",
        "pollutant": "CO2",
        "threshold_value": 250000.0,
        "unit": "g",
        "averaging_period": "per_trip_record",
        "governing_reference": "NTEIS v0.1 Informational Prototype Benchmark (non-regulatory)",
        "geographic_scope": "All India Synthetic Corridors",
        "rule_version": "v1.0-2026",
        "severity": "warning",
        "explanation": (
            "Flags synthetic single-trip road CO2 estimates exceeding 250 kg for analyst review. "
            "Informational only; not a regulatory limit."
        ),
        "is_active": True,
    },
    {
        "id": "30000000-0000-4000-8000-000000000002",
        "rule_code": "PROTO-MAR-SOX-VOYAGE",
        "indicator_id": "IND-MA-VOY-EMISSIONS",
        "transport_mode": "maritime",
        "pollutant": "SOx",
        "threshold_value": 150.0,
        "unit": "g",
        "averaging_period": "per_voyage_record",
        "governing_reference": (
            "NTEIS v0.1 Informational Prototype Reference (MARPOL Annex VI context, non-regulatory)"
        ),
        "geographic_scope": "Coastal & International Prototype Lanes",
        "rule_version": "v1.0-2026",
        "severity": "advisory",
        "explanation": (
            "Flags synthetic maritime SOx voyage estimates exceeding 150 g for analyst inspection. "
            "Not an IMO/MARPOL enforcement determination."
        ),
        "is_active": True,
    },
    {
        "id": "30000000-0000-4000-8000-000000000003",
        "rule_code": "PROTO-AVI-NOX-LEG",
        "indicator_id": "IND-AV-CO2-OPS",
        "transport_mode": "aviation",
        "pollutant": "NOx",
        "threshold_value": 500.0,
        "unit": "g",
        "averaging_period": "per_flight_record",
        "governing_reference": "NTEIS v0.1 Informational Prototype Reference (non-regulatory)",
        "geographic_scope": "Domestic & International Prototype Trunks",
        "rule_version": "v1.0-2026",
        "severity": "advisory",
        "explanation": (
            "Flags synthetic aviation NOx flight estimates exceeding 500 g for review. "
            "Operational estimate only; not a CORSIA compliance determination."
        ),
        "is_active": True,
    },
]


def list_indicators(domain: Optional[str] = None) -> List[Dict[str, Any]]:
    if not domain or domain.strip().lower() == "all":
        return list(INDICATOR_REGISTRY)
    target = domain.strip().lower()
    return [i for i in INDICATOR_REGISTRY if i["transport_domain"] == target]
