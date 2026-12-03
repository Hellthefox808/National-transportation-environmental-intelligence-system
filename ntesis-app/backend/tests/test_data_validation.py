"""Emission factor and record validation tests.

Validates that emission factors and emission records conform to schema,
domain, and synthetic-data constraints before being accepted by the backend.
"""
from __future__ import annotations

from dataclasses import asdict
from datetime import datetime, timezone
from decimal import Decimal
import re

import pytest

from conftest import (
    EmissionFactor,
    EmissionRecord,
    FuelType,
    Provenance,
    VehicleType,
)


class TestEmissionFactorValidation:
    """Acceptance criteria: emission factors must be well-formed, versioned,
    non-negative, and synthetic-marked in the prototype."""

    def test_required_fields_present(self, emission_factors):
        for factor in emission_factors:
            d = asdict(factor)
            for field in ("id", "vehicle_type", "fuel_type", "g_per_km",
                          "year", "source", "version"):
                assert field in d and d[field] is not None, f"missing {field}"

    def test_g_per_km_non_negative(self, emission_factors):
        for factor in emission_factors:
            assert factor.g_per_km >= 0.0
            assert isinstance(factor.g_per_km, (int, float))

    def test_year_in_valid_range(self, emission_factors):
        current = datetime.now(timezone.utc).year
        for factor in emission_factors:
            assert 1990 <= factor.year <= current + 1

    def test_version_semver_like(self, emission_factors):
        pattern = re.compile(r"^\d+\.\d+\.\d+(-[A-Za-z0-9.-]+)?$")
        for factor in emission_factors:
            assert pattern.match(factor.version), factor.version

    def test_synthetic_flag_set(self, emission_factors):
        # Prototype boundary: no real reference factors allowed.
        for factor in emission_factors:
            assert factor.synthetic is True

    def test_no_duplicate_factor_key(self, emission_factors):
        keys = [(f.vehicle_type, f.fuel_type, f.year, f.version)
                for f in emission_factors]
        assert len(keys) == len(set(keys)), "duplicate emission factor key"

    def test_known_petrol_factor_value(self, emission_factors):
        factor = next(f for f in emission_factors
                      if f.vehicle_type == VehicleType.ICE_PETROL
                      and f.fuel_type == FuelType.PETROL)
        # Independently calculated reference value for this synthetic factor.
        assert factor.g_per_km == 192.0

    def test_factor_id_format(self, emission_factors):
        pattern = re.compile(r"^ef_[a-z0-9_]+$")
        for factor in emission_factors:
            assert pattern.match(factor.id), factor.id


class TestEmissionRecordValidation:
    """Acceptance criteria: records must reference a known factor, carry a
    valid provenance class, non-negative distance, and synthetic flag."""

    def test_required_fields_present(self, base_record):
        d = asdict(base_record)
        for field in ("id", "vehicle_id", "distance_km", "emission_factor_id",
                      "co2_tailpipe_g", "co2_lifecycle_g", "provenance",
                      "timestamp", "synthetic"):
            assert field in d and d[field] is not None, f"missing {field}"

    def test_distance_non_negative(self, engine):
        with pytest.raises((ValueError, AssertionError)):
            engine.record(
                vehicle_id="veh_001",
                distance_km=-10.0,
                emission_factor_id="ef_ice_petrol_2024_v1",
                provenance=Provenance.MEASURED,
            )

    def test_co2_non_negative(self, base_record):
        assert base_record.co2_tailpipe_g >= 0.0
        assert base_record.co2_lifecycle_g >= 0.0

    def test_provenance_is_valid_enum(self, base_record, provenance):
        assert base_record.provenance in (provenance.MEASURED,
                                          provenance.ESTIMATED,
                                          provenance.MODELLED)

    def test_references_known_factor(self, engine, base_record):
        assert base_record.emission_factor_id in engine._factors

    def test_timestamp_is_utc_aware(self, base_record):
        assert base_record.timestamp.tzinfo is not None
        assert base_record.timestamp.tzinfo.utcoffset(base_record.timestamp) is not None

    def test_synthetic_flag_set(self, base_record):
        assert base_record.synthetic is True

    def test_record_id_format(self, base_record):
        assert re.match(r"^rec_[a-z0-9]{12}$", base_record.id)

    def test_metadata_is_dict(self, base_record):
        assert isinstance(base_record.metadata, dict)

    def test_decimal_precision(self, engine):
        record = engine.record(
            vehicle_id="veh_002",
            distance_km=100.0,
            emission_factor_id="ef_ice_petrol_2024_v1",
            provenance=Provenance.ESTIMATED,
        )
        expected = Decimal("19200.000000")
        assert Decimal(str(record.co2_tailpipe_g)) == expected

