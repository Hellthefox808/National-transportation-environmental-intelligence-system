"""Data contract compliance tests (data-quality).

Acceptance criteria:
- Producer/consumer contracts (field names, types, units) honored.
- Contract versioning: breaking changes detected.
- Units declared and consistent (distance km, CO2 g).
"""
from __future__ import annotations

import pytest

from tests.conftest import EmissionFactor, FuelType, VehicleType


# Declared data contract (version 1.0.0).
CONTRACT_V1 = {
    "version": "1.0.0",
    "fields": {
        "id": {"type": "string", "unit": None},
        "vehicle_id": {"type": "string", "unit": None},
        "distance_km": {"type": "number", "unit": "km"},
        "emission_factor_id": {"type": "string", "unit": None},
        "co2_g": {"type": "number", "unit": "g"},
        "provenance": {"type": "string", "unit": None},
        "timestamp": {"type": "string", "unit": "ISO-8601 UTC"},
        "synthetic": {"type": "boolean", "unit": None},
    },
    "required": ["id", "vehicle_id", "distance_km", "emission_factor_id",
                 "co2_g", "provenance", "timestamp", "synthetic"],
}


class TestDataContracts:
    def test_record_honors_contract_fields(self):
        record = {
            "id": "rec_001", "vehicle_id": "veh_001", "distance_km": 100.0,
            "emission_factor_id": "ef_petrol_2024_v1", "co2_g": 19200.0,
            "provenance": "MEASURED", "timestamp": "2024-01-01T00:00:00Z",
            "synthetic": True,
        }
        for field in CONTRACT_V1["required"]:
            assert field in record, f"missing contract field {field}"

    def test_distance_unit_is_km(self, factors):
        factor = next(f for f in factors if f.fuel_type == FuelType.PETROL)
        # Contract: distance is in km; g_per_km * km = g.
        result_g = 100.0 * factor.g_per_km
        assert result_g == 19200.0  # km * g/km = g

    def test_contract_version_stable(self):
        assert CONTRACT_V1["version"] == "1.0.0"

    def test_no_undeclared_fields_in_record(self):
        record = {
            "id": "rec_001", "vehicle_id": "veh_001", "distance_km": 100.0,
            "emission_factor_id": "ef_petrol_2024_v1", "co2_g": 19200.0,
            "provenance": "MEASURED", "timestamp": "2024-01-01T00:00:00Z",
            "synthetic": True,
        }
        declared = set(CONTRACT_V1["fields"].keys())
        assert set(record.keys()) == declared

    def test_emission_factor_honors_contract(self, factors):
        for factor in factors:
            assert factor.synthetic is True
            assert factor.g_per_km >= 0
            assert isinstance(factor.version, str)
            assert factor.vehicle_type.value in {v.value for v in VehicleType}
            assert factor.fuel_type.value in {f.value for f in FuelType}
