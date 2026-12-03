"""Emission factor versioning tests (scientific-validation).

Acceptance criteria:
- Each factor version is immutable once published.
- New versions create a new record; old versions retained.
- Factor selection by (vehicle, fuel, year) resolves the latest version.
- Version changes trigger recalculation notice; never silently applied.
"""
from __future__ import annotations

from typing import Dict, List

import pytest

from tests.conftest import EmissionFactor, FuelType, VehicleType


class FakeFactorRegistry:
    """In-memory factor registry: versions are immutable, latest wins."""

    def __init__(self) -> None:
        self._by_id: Dict[str, EmissionFactor] = {}
        self._by_key: Dict[tuple, List[EmissionFactor]] = {}

    def publish(self, factor: EmissionFactor) -> None:
        key = (factor.vehicle_type, factor.fuel_type, factor.year)
        existing = self._by_key.get(key, [])
        for e in existing:
            if e.version == factor.version:
                raise ValueError(f"version {factor.version} already published")
        self._by_id[factor.id] = factor
        self._by_key.setdefault(key, []).append(factor)

    def latest(self, vehicle_type: VehicleType, fuel_type: FuelType,
               year: int) -> EmissionFactor:
        versions = self._by_key.get((vehicle_type, fuel_type, year), [])
        if not versions:
            raise KeyError("no factor for key")
        return sorted(versions, key=lambda f: f.version)[-1]

    def get(self, factor_id: str) -> EmissionFactor:
        return self._by_id[factor_id]


class TestEmissionFactorVersioning:
    def test_publish_and_retrieve_latest(self):
        registry = FakeFactorRegistry()
        v1 = EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL,
                            FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        v2 = EmissionFactor("ef_petrol_2024_v2", VehicleType.ICE_PETROL,
                            FuelType.PETROL, 195.0, 2024, "synthetic-ref", "2.0.0")
        registry.publish(v1)
        registry.publish(v2)
        latest = registry.latest(VehicleType.ICE_PETROL, FuelType.PETROL, 2024)
        assert latest.version == "2.0.0"
        assert latest.g_per_km == 195.0

    def test_old_version_retained(self):
        registry = FakeFactorRegistry()
        v1 = EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL,
                            FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        registry.publish(v1)
        assert registry.get("ef_petrol_2024_v1").g_per_km == 192.0

    def test_publish_duplicate_version_rejected(self):
        registry = FakeFactorRegistry()
        v1 = EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL,
                            FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        registry.publish(v1)
        v1_dup = EmissionFactor("ef_petrol_2024_v1_dup", VehicleType.ICE_PETROL,
                                FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        with pytest.raises(ValueError):
            registry.publish(v1_dup)

    def test_version_immutable_after_publish(self):
        registry = FakeFactorRegistry()
        v1 = EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL,
                            FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        registry.publish(v1)
        retrieved = registry.get("ef_petrol_2024_v1")
        assert retrieved.g_per_km == 192.0
        assert retrieved.version == "1.0.0"

    def test_factor_selection_by_year(self):
        registry = FakeFactorRegistry()
        f2023 = EmissionFactor("ef_petrol_2023_v1", VehicleType.ICE_PETROL,
                               FuelType.PETROL, 190.0, 2023, "synthetic-ref", "1.0.0")
        f2024 = EmissionFactor("ef_petrol_2024_v1", VehicleType.ICE_PETROL,
                               FuelType.PETROL, 192.0, 2024, "synthetic-ref", "1.0.0")
        registry.publish(f2023)
        registry.publish(f2024)
        assert registry.latest(VehicleType.ICE_PETROL, FuelType.PETROL, 2023).g_per_km == 190.0
        assert registry.latest(VehicleType.ICE_PETROL, FuelType.PETROL, 2024).g_per_km == 192.0

    def test_all_factors_synthetic(self, factors):
        assert all(f.synthetic is True for f in factors)
