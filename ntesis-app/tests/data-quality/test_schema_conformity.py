"""Schema conformity tests (data-quality).

Acceptance criteria:
- Emission records and factors conform to their JSON schemas.
- Required fields present; types and ranges enforced.
- Additional/properties not in schema rejected in strict mode.
"""
from __future__ import annotations

from jsonschema import Draft7Validator, ValidationError
import pytest

from tests.conftest import EmissionFactor, FuelType, Provenance, VehicleType


EMISSION_FACTOR_SCHEMA = {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "required": ["id", "vehicle_type", "fuel_type", "g_per_km", "year",
                 "source", "version", "synthetic"],
    "properties": {
        "id": {"type": "string", "pattern": "^ef_[a-z0-9_]+$"},
        "vehicle_type": {"type": "string", "enum": [e.value for e in VehicleType]},
        "fuel_type": {"type": "string", "enum": [e.value for e in FuelType]},
        "g_per_km": {"type": "number", "minimum": 0},
        "year": {"type": "integer", "minimum": 1990, "maximum": 2100},
        "source": {"type": "string"},
        "version": {"type": "string", "pattern": r"^\d+\.\d+\.\d+$"},
        "synthetic": {"type": "boolean", "const": True},
    },
    "additionalProperties": False,
}

EMISSION_RECORD_SCHEMA = {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "required": ["id", "vehicle_id", "distance_km", "emission_factor_id",
                 "co2_g", "provenance", "timestamp", "synthetic"],
    "properties": {
        "id": {"type": "string", "pattern": "^rec_[a-z0-9]+$"},
        "vehicle_id": {"type": "string"},
        "distance_km": {"type": "number", "minimum": 0},
        "emission_factor_id": {"type": "string", "pattern": "^ef_"},
        "co2_g": {"type": "number", "minimum": 0},
        "provenance": {"type": "string", "enum": [e.value for e in Provenance]},
        "timestamp": {"type": "string", "format": "date-time"},
        "synthetic": {"type": "boolean", "const": True},
    },
    "additionalProperties": False,
}


class TestEmissionFactorSchema:
    def test_valid_factor_passes(self, factors):
        validator = Draft7Validator(EMISSION_FACTOR_SCHEMA)
        for factor in factors:
            instance = {
                "id": factor.id,
                "vehicle_type": factor.vehicle_type.value,
                "fuel_type": factor.fuel_type.value,
                "g_per_km": factor.g_per_km,
                "year": factor.year,
                "source": factor.source,
                "version": factor.version,
                "synthetic": factor.synthetic,
            }
            errors = list(validator.iter_errors(instance))
            assert not errors, [e.message for e in errors]

    def test_rejects_additional_properties(self):
        validator = Draft7Validator(EMISSION_FACTOR_SCHEMA)
        instance = {
            "id": "ef_x", "vehicle_type": "ICE_PETROL", "fuel_type": "PETROL",
            "g_per_km": 192.0, "year": 2024, "source": "synthetic-reference",
            "version": "1.0.0", "synthetic": True, "extra_field": "nope",
        }
        with pytest.raises(ValidationError):
            validator.validate(instance)

    def test_rejects_non_synthetic_factor(self):
        validator = Draft7Validator(EMISSION_FACTOR_SCHEMA)
        instance = {
            "id": "ef_x", "vehicle_type": "ICE_PETROL", "fuel_type": "PETROL",
            "g_per_km": 192.0, "year": 2024, "source": "live-gov-db",
            "version": "1.0.0", "synthetic": False,
        }
        with pytest.raises(ValidationError):
            validator.validate(instance)

    def test_rejects_negative_g_per_km(self):
        validator = Draft7Validator(EMISSION_FACTOR_SCHEMA)
        instance = {
            "id": "ef_x", "vehicle_type": "ICE_PETROL", "fuel_type": "PETROL",
            "g_per_km": -5.0, "year": 2024, "source": "synthetic-reference",
            "version": "1.0.0", "synthetic": True,
        }
        with pytest.raises(ValidationError):
            validator.validate(instance)


class TestEmissionRecordSchema:
    def test_valid_record_passes(self):
        validator = Draft7Validator(EMISSION_RECORD_SCHEMA)
        instance = {
            "id": "rec_abc123", "vehicle_id": "veh_001",
            "distance_km": 100.0, "emission_factor_id": "ef_petrol_2024_v1",
            "co2_g": 19200.0, "provenance": "MEASURED",
            "timestamp": "2024-01-01T00:00:00Z", "synthetic": True,
        }
        validator.validate(instance)

    def test_rejects_invalid_provenance(self):
        validator = Draft7Validator(EMISSION_RECORD_SCHEMA)
        instance = {
            "id": "rec_abc123", "vehicle_id": "veh_001",
            "distance_km": 100.0, "emission_factor_id": "ef_petrol_2024_v1",
            "co2_g": 19200.0, "provenance": "GUESSED",
            "timestamp": "2024-01-01T00:00:00Z", "synthetic": True,
        }
        with pytest.raises(ValidationError):
            validator.validate(instance)

    def test_rejects_non_synthetic_record(self):
        validator = Draft7Validator(EMISSION_RECORD_SCHEMA)
        instance = {
            "id": "rec_abc123", "vehicle_id": "veh_001",
            "distance_km": 100.0, "emission_factor_id": "ef_petrol_2024_v1",
            "co2_g": 19200.0, "provenance": "MEASURED",
            "timestamp": "2024-01-01T00:00:00Z", "synthetic": False,
        }
        with pytest.raises(ValidationError):
            validator.validate(instance)
