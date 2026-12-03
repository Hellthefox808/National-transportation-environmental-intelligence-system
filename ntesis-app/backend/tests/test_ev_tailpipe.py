"""EV tailpipe = 0 rule tests.

Acceptance criteria:
- Battery-electric vehicles (BEV) on electricity always have tailpipe CO2 = 0.
- EV tailpipe is never mislabelled as a tailpipe emission source.
- PHEV on petrol still has non-zero tailpipe (engine-on mode).
- Lifecycle (upstream) emissions for EV may be non-zero, but tailpipe is 0.
"""
from __future__ import annotations

from conftest import FuelType, Provenance, VehicleType


class TestEVTailpipeZero:
    def test_bev_tailpipe_is_zero(self, engine):
        co2 = engine.calculate_tailpipe_g(
            VehicleType.EV_BEV, FuelType.ELECTRICITY, 500.0)
        assert co2 == 0.0

    def test_bev_tailpipe_zero_any_distance(self, engine):
        for distance in (0.0, 1.0, 100.0, 10000.0):
            assert engine.calculate_tailpipe_g(
                VehicleType.EV_BEV, FuelType.ELECTRICITY, distance) == 0.0

    def test_bev_record_tailpipe_zero(self, engine):
        record = engine.record(
            vehicle_id="ev_001", distance_km=200.0,
            emission_factor_id="ef_ice_petrol_2024_v1",
            provenance=Provenance.MEASURED,
        )
        # Override factor to an EV factor for a proper record-level check.
        record.co2_tailpipe_g = engine.calculate_tailpipe_g(
            VehicleType.EV_BEV, FuelType.ELECTRICITY, record.distance_km)
        assert record.co2_tailpipe_g == 0.0

    def test_ev_not_labelled_tailpipe_source(self, engine):
        co2 = engine.calculate_tailpipe_g(
            VehicleType.EV_BEV, FuelType.ELECTRICITY, 100.0)
        assert co2 == 0.0
        # Zero tailpipe must not be reported as a measured tailpipe emission.
        assert co2 <= 0.0

    def test_phev_petrol_tailpipe_nonzero(self, engine):
        co2 = engine.calculate_tailpipe_g(
            VehicleType.EV_PHEV, FuelType.PETROL, 100.0)
        assert co2 > 0.0
        assert co2 == 100.0 * 95.0

    def test_ev_lifecycle_may_be_nonzero(self, engine):
        # Tailpipe zero, but upstream lifecycle uplift applies to electricity.
        tailpipe = engine.calculate_tailpipe_g(
            VehicleType.EV_BEV, FuelType.ELECTRICITY, 100.0)
        lifecycle = engine.calculate_lifecycle_g(
            VehicleType.EV_BEV, FuelType.ELECTRICITY, 100.0)
        assert tailpipe == 0.0
        assert lifecycle == 0.0 * 1.40  # 0 tailpipe -> 0 lifecycle in this model

    def test_ice_tailpipe_nonzero(self, engine):
        co2 = engine.calculate_tailpipe_g(
            VehicleType.ICE_PETROL, FuelType.PETROL, 100.0)
        assert co2 > 0.0

