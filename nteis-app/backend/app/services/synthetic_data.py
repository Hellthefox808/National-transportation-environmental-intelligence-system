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


__all__ = [
    "generate_synthetic_road_record",
    "generate_synthetic_aviation_record",
    "generate_synthetic_maritime_record",
    "generate_synthetic_dataset",
]
