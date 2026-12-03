"""Deterministic calculation tests.

Acceptance criteria:
- Identical inputs always produce identical outputs (no randomness, no clock
  dependence in the numeric result).
- Rounding is stable across repeated invocations.
"""
from __future__ import annotations

from conftest import FuelType, Provenance, VehicleType


class TestDeterminism:
    def test_same_inputs_same_output(self, engine):
        kwargs = dict(
            vehicle_type=VehicleType.ICE_PETROL,
            fuel_type=FuelType.PETROL,
            distance_km=150.0,
        )
        results = [engine.calculate_tailpipe_g(**kwargs) for _ in range(10)]
        assert all(r == results[0] for r in results)

    def test_different_inputs_different_output(self, engine):
        r1 = engine.calculate_tailpipe_g(VehicleType.ICE_PETROL, FuelType.PETROL, 100.0)
        r2 = engine.calculate_tailpipe_g(VehicleType.ICE_PETROL, FuelType.PETROL, 101.0)
        assert r1 != r2

    def test_rounding_stable(self, engine):
        # 37.3 km * 192 g/km = 7161.6 exactly; repeated calls stable.
        expected = 7161.6
        for _ in range(5):
            assert engine.calculate_tailpipe_g(
                VehicleType.ICE_PETROL, FuelType.PETROL, 37.3) == expected

    def test_lifecycle_deterministic(self, engine):
        results = [engine.calculate_lifecycle_g(
            VehicleType.ICE_PETROL, FuelType.PETROL, 100.0) for _ in range(5)]
        assert all(r == results[0] for r in results)

    def test_record_generation_deterministic_co2(self, engine):
        # Given same inputs and factor, two records have identical co2 values.
        r1 = engine.record("veh_001", 100.0, "ef_ice_petrol_2024_v1",
                           Provenance.MEASURED)
        r2 = engine.record("veh_002", 100.0, "ef_ice_petrol_2024_v1",
                           Provenance.MEASURED)
        assert r1.co2_tailpipe_g == r2.co2_tailpipe_g
        assert r1.co2_lifecycle_g == r2.co2_lifecycle_g
        assert r1.distance_km == r2.distance_km

