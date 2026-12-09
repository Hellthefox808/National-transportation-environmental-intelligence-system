"""Synthetic data generator for NTEIS v0.1 prototype.

All data is SYNTHETIC — clearly labelled as simulated.
No live government database access. No real citizen location histories.
Synthetic identifiers used throughout (including synthetic IMO IDs).
"""

import uuid
import random
from datetime import datetime, timezone
from typing import List, Dict, Any

from app.services.emission_engine import EmissionEngine, CalculationResult


# Synthetic vehicle categories and fuel categories
VEHICLE_CATEGORIES = [
    "two-wheeler", "three-wheeler", "passenger car",
    "light commercial vehicle", "heavy commercial vehicle", "bus"
]

FUEL_CATEGORIES = ["petrol", "diesel", "CNG", "CBG", "hybrid", "electric"]

# Valid (vehicle_category, fuel_category) pairs that have emission factors
VALID_ROAD_COMBINATIONS = [
    ("passenger car", "petrol"),
    ("passenger car", "diesel"),
    ("passenger car", "CNG"),
    ("passenger car", "electric"),
    ("two-wheeler", "petrol"),
    ("bus", "diesel"),
    ("bus", "CNG"),
    ("bus", "petrol"),
    ("light commercial vehicle", "diesel"),
    ("light commercial vehicle", "petrol"),
    ("light commercial vehicle", "CNG"),
    ("heavy commercial vehicle", "diesel"),
    ("two-wheeler", "diesel"),
    ("three-wheeler", "petrol"),
    ("passenger car", "hybrid"),
    ("two-wheeler", "electric"),
    ("bus", "electric"),
]

REGIONS = ["North", "South", "East", "West", "Central"]

AIRCRAFT_CATEGORIES = ["narrow-body", "wide-body", "regional", "cargo"]

VESSEL_CATEGORIES = ["coastal tanker", "container feeder", "bulk carrier", "fishing vessel"]

# Synthetic IMO ID prefix (clearly synthetic)
SYNTHETIC_IMO_PREFIX = "SYN-IMO"


def generate_synthetic_road_record(index: int) -> Dict[str, Any]:
    vehicle_category, fuel_category = random.choice(VALID_ROAD_COMBINATIONS)
    distance_km = round(random.uniform(10, 500), 2)
    pollutant = random.choice(["CO2", "NOx", "PM"])

    result: CalculationResult = EmissionEngine.calculate_road(
        vehicle_category=vehicle_category,
        fuel_category=fuel_category,
        distance_km=distance_km,
        pollutant=pollutant,
    )

    return {
        "record_id": str(uuid.uuid4()),
        "transport_mode": "road",
        "vehicle_category": vehicle_category,
        "fuel_category": fuel_category,
        "distance_km": distance_km,
        "fuel_consumed_l": (
            round(distance_km / random.uniform(8, 15), 2)
            if fuel_category != "electric"
            else None
        ),
        "pollutant": pollutant,
        "emission_value": result.emission_value,
        "emission_unit": result.emission_unit,
        "provenance_class": result.provenance_class,
        "methodology_version": result.methodology_version,
        "emission_factor_id": result.emission_factor_id,
        "reporting_period": "2026-12",
        "calculation_timestamp": datetime.now(timezone.utc).isoformat(),
        "source_dataset": "synthetic_prototype_v0.1",
        "source_record_id": f"SYN-ROAD-{index:06d}",
        "quality_validation_status": "pending",
        "metadata": {
            "region": random.choice(REGIONS),
            "road_type": random.choice(["urban", "highway", "rural"]),
            "time_of_day": random.choice(["morning", "afternoon", "evening", "night"]),
            "synthetic": True,
        },
        "notes": result.notes,
    }


def generate_synthetic_aviation_record(index: int) -> Dict[str, Any]:
    aircraft_category = random.choice(AIRCRAFT_CATEGORIES)
    is_international = random.choice([True, False])
    distance_km = round(random.uniform(200, 5000), 2)
    pollutant = random.choice(["CO2", "NOx"])

    result: CalculationResult = EmissionEngine.calculate_aviation(
        flight_distance_km=distance_km,
        is_international=is_international,
        pollutant=pollutant,
    )

    return {
        "record_id": str(uuid.uuid4()),
        "transport_mode": "aviation",
        "aircraft_category": aircraft_category,
        "flight_distance_km": distance_km,
        "is_international": is_international,
        "pollutant": pollutant,
        "emission_value": result.emission_value,
        "emission_unit": result.emission_unit,
        "provenance_class": result.provenance_class,
        "methodology_version": result.methodology_version,
        "emission_factor_id": result.emission_factor_id,
        "reporting_period": "2026-12",
        "calculation_timestamp": datetime.now(timezone.utc).isoformat(),
        "source_dataset": "synthetic_prototype_v0.1",
        "source_record_id": f"SYN-AVI-{index:06d}",
        "quality_validation_status": "pending",
        "metadata": {
            "corsia_eligible": None,  # determined separately per ICAO rules
            "domestic_flight": not is_international,
            "synthetic": True,
        },
        "notes": result.notes,
    }


def generate_synthetic_maritime_record(index: int) -> Dict[str, Any]:
    vessel_category = random.choice(VESSEL_CATEGORIES)
    is_international = random.choice([True, False])
    distance_km = round(random.uniform(100, 3000), 2)
    pollutant = random.choice(["CO2", "SOx", "NOx"])

    result: CalculationResult = EmissionEngine.calculate_maritime(
        voyage_distance_km=distance_km,
        is_international=is_international,
        pollutant=pollutant,
    )

    # Synthetic IMO ID
    synthetic_imo = f"{SYNTHETIC_IMO_PREFIX}-{random.randint(1000000, 9999999)}"

    return {
        "record_id": str(uuid.uuid4()),
        "transport_mode": "maritime",
        "vessel_category": vessel_category,
        "synthetic_imo_id": synthetic_imo,
        "voyage_distance_km": distance_km,
        "is_international": is_international,
        "pollutant": pollutant,
        "emission_value": result.emission_value,
        "emission_unit": result.emission_unit,
        "provenance_class": result.provenance_class,
        "methodology_version": result.methodology_version,
        "emission_factor_id": result.emission_factor_id,
        "reporting_period": "2026-12",
        "calculation_timestamp": datetime.now(timezone.utc).isoformat(),
        "source_dataset": "synthetic_prototype_v0.1",
        "source_record_id": f"SYN-MAR-{index:06d}",
        "quality_validation_status": "pending",
        "metadata": {
            "voyage_type": random.choice(["domestic_coastal", "international", "port", "at_sea"]),
            "synthetic": True,
        },
        "notes": result.notes,
    }


def generate_synthetic_dataset(
    road_count: int = 50,
    aviation_count: int = 20,
    maritime_count: int = 20,
) -> Dict[str, List[Dict[str, Any]]]:
    """Generate a complete synthetic prototype dataset."""
    return {
        "road": [generate_synthetic_road_record(i) for i in range(road_count)],
        "aviation": [generate_synthetic_aviation_record(i) for i in range(aviation_count)],
        "maritime": [generate_synthetic_maritime_record(i) for i in range(maritime_count)],
    }


def build_showcase_records() -> List[Dict[str, Any]]:
    """Build 12 deterministic synthetic records across Road, Aviation, and Maritime."""
    specs: List[Dict[str, Any]] = [
        {
            "mode": "road",
            "vehicle": "heavy commercial vehicle",
            "fuel": "diesel",
            "distance": 1420.0,
            "pollutant": "CO2",
            "corridor": "Delhi-Mumbai Freight Spine",
        },
        {
            "mode": "road",
            "vehicle": "heavy commercial vehicle",
            "fuel": "diesel",
            "distance": 1420.0,
            "pollutant": "NOx",
            "corridor": "Delhi-Mumbai Freight Spine",
        },
        {
            "mode": "road",
            "vehicle": "passenger car",
            "fuel": "E20",
            "distance": 85.0,
            "pollutant": "CO2",
            "corridor": "Bengaluru Urban E20 Fleet",
        },
        {
            "mode": "road",
            "vehicle": "bus",
            "fuel": "CNG",
            "distance": 210.0,
            "pollutant": "CO2",
            "corridor": "NCR-Jaipur CNG Express",
        },
        {
            "mode": "road",
            "vehicle": "bus",
            "fuel": "electric",
            "distance": 160.0,
            "pollutant": "CO2",
            "corridor": "Pune Metro Feeder EV",
        },
        {
            "mode": "road",
            "vehicle": "two-wheeler",
            "fuel": "petrol",
            "distance": 42.0,
            "pollutant": "CO2",
            "corridor": "Hyderabad Commuter Ring",
        },
        {
            "mode": "aviation",
            "vehicle": "narrow-body",
            "fuel": "jet_fuel",
            "distance": 1150.0,
            "intl": False,
            "pollutant": "CO2",
            "corridor": "DEL-BOM Domestic Trunk",
        },
        {
            "mode": "aviation",
            "vehicle": "narrow-body",
            "fuel": "jet_fuel",
            "distance": 1150.0,
            "intl": False,
            "pollutant": "NOx",
            "corridor": "DEL-BOM Domestic Trunk",
        },
        {
            "mode": "aviation",
            "vehicle": "wide-body",
            "fuel": "jet_fuel",
            "distance": 3850.0,
            "intl": True,
            "pollutant": "CO2",
            "corridor": "BLR-SIN International Arc",
        },
        {
            "mode": "maritime",
            "vehicle": "coastal tanker",
            "fuel": "marine_fuel",
            "distance": 1080.0,
            "intl": False,
            "pollutant": "CO2",
            "corridor": "Mumbai-Kochi Coastal Lane",
        },
        {
            "mode": "maritime",
            "vehicle": "coastal tanker",
            "fuel": "marine_fuel",
            "distance": 1080.0,
            "intl": False,
            "pollutant": "SOx",
            "corridor": "Mumbai-Kochi Coastal Lane",
        },
        {
            "mode": "maritime",
            "vehicle": "container feeder",
            "fuel": "marine_fuel",
            "distance": 2400.0,
            "intl": True,
            "pollutant": "NOx",
            "corridor": "Chennai-Colombo Feeder",
        },
    ]

    records: List[Dict[str, Any]] = []
    for idx, spec in enumerate(specs, start=1):
        mode = str(spec["mode"])
        dist = float(spec["distance"])
        pol = str(spec["pollutant"])
        if mode == "road":
            calc = EmissionEngine.calculate_road(
                vehicle_category=str(spec["vehicle"]),
                fuel_category=str(spec["fuel"]),
                distance_km=dist,
                pollutant=pol,
            )
        elif mode == "aviation":
            calc = EmissionEngine.calculate_aviation(
                flight_distance_km=dist,
                is_international=bool(spec.get("intl")),
                pollutant=pol,
            )
        else:
            calc = EmissionEngine.calculate_maritime(
                voyage_distance_km=dist,
                is_international=bool(spec.get("intl")),
                pollutant=pol,
            )
        records.append(
            {
                "transport_mode": mode,
                "vehicle_category": spec["vehicle"],
                "fuel_category": spec["fuel"],
                "distance_km": dist,
                "pollutant": pol,
                "emission_value": calc.emission_value,
                "emission_unit": calc.emission_unit,
                "provenance_class": calc.provenance_class,
                "methodology_version": calc.methodology_version,
                "emission_factor_version": EmissionEngine.METHODOLOGY_VERSION,
                "reporting_period": "2026-12",
                "source_dataset": "synthetic",
                "source_record_id": f"SYN-SHOWCASE-{idx:03d}",
                "quality_validation_status": "validated",
                "notes": calc.notes or f"Synthetic corridor sample: {spec['corridor']}",
                "metadata": {
                    "synthetic": True,
                    "corridor": spec["corridor"],
                    "inputs": calc.calculation_inputs,
                },
            }
        )
    return records


def seed_user_showcase_data(
    db: Any,
    owner_user_id: uuid.UUID,
    actor_username: str,
    *,
    only_if_empty: bool = True,
) -> int:
    """Persist deterministic synthetic records & baseline alerts for a prototype user."""
    from app.models.emission import AlertEvent, AlertRule, AuditLog, EmissionRecord

    existing = (
        db.query(EmissionRecord)
        .filter(EmissionRecord.owner_user_id == owner_user_id)
        .count()
    )
    if only_if_empty and existing > 0:
        return 0

    now = datetime.now(timezone.utc)
    rows = build_showcase_records()
    for item in rows:
        meta = dict(item["metadata"])
        meta["actor"] = actor_username
        db.add(
            EmissionRecord(
                owner_user_id=owner_user_id,
                transport_mode=item["transport_mode"],
                vehicle_category=item["vehicle_category"],
                fuel_category=item["fuel_category"],
                distance_km=item["distance_km"],
                pollutant=item["pollutant"],
                emission_value=item["emission_value"],
                emission_unit=item["emission_unit"],
                provenance_class=item["provenance_class"],
                methodology_version=item["methodology_version"],
                emission_factor_version=item["emission_factor_version"],
                reporting_period=item["reporting_period"],
                calculation_timestamp=now,
                source_dataset=item["source_dataset"],
                source_record_id=item["source_record_id"],
                quality_validation_status=item["quality_validation_status"],
                extra_metadata=meta,
                notes=item["notes"],
            )
        )

    if db.query(AlertEvent).count() == 0:
        rules = {r.rule_code: r for r in db.query(AlertRule).all()}
        sample_alerts = [
            (
                "SYN-ROAD-CO2-01",
                "road",
                "CO2",
                923000.0,
                250000.0,
                "g",
                "warning",
                "[SYN-ROAD-CO2-01] Synthetic road CO2 estimate 923000 g "
                "exceeded informational threshold 250000 g.",
            ),
            (
                "SYN-MAR-SOX-01",
                "maritime",
                "SOx",
                54.0,
                50.0,
                "g",
                "info",
                "[SYN-MAR-SOX-01] Synthetic maritime SOx estimate 54 g "
                "exceeded informational threshold 50 g.",
            ),
        ]
        for code, mode, pol, obs, thresh, unit, sev, msg in sample_alerts:
            rule = rules.get(code)
            db.add(
                AlertEvent(
                    rule_id=rule.id if rule is not None else None,
                    rule_code=code,
                    transport_mode=mode,
                    pollutant=pol,
                    observed_value=obs,
                    threshold_value=thresh,
                    unit=unit,
                    severity=sev,
                    provenance_class="ESTIMATED",
                    synthetic=True,
                    message=msg,
                    triggered_by=actor_username[:100],
                )
            )

    db.add(
        AuditLog(
            actor_user_id=owner_user_id,
            actor_id=actor_username[:100],
            action="synthetic_baseline.seeded",
            resource_type="emission_record",
            resource_id=str(owner_user_id),
            details={"record_count": len(rows), "synthetic": True},
        )
    )
    db.commit()
    return len(rows)


__all__ = [
    "generate_synthetic_road_record",
    "generate_synthetic_aviation_record",
    "generate_synthetic_maritime_record",
    "generate_synthetic_dataset",
    "build_showcase_records",
    "seed_user_showcase_data",
]
