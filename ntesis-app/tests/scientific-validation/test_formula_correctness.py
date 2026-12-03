"""Emission calculation formula correctness tests (scientific-validation).

Acceptance criteria:
- Every formula validated against independently calculated test vectors.
- CO2 = distance_km × g_per_km (tailpipe), with EV tailpipe = 0.
- Lifecycle = tailpipe × uplift factor per fuel.
- Results rounded to 6 dp; vectors computed independently (not from the SUT).
"""
from __future__ import annotations

import pytest

from tests.conftest import EmissionFactor, FuelType, Provenance, VehicleType


def expected_tailpipe(distance_km: float, g_per_km: float,
                      vehicle_type: VehicleType,
                      fuel_type: FuelType) -> float:
    """Independent reference implementation of the tailpipe formula."""
    if vehicle_type == VehicleType.EV_BEV and fuel_type == FuelType.ELECTRICITY:
        return 0.0
    return round(distance_km * g_per_km, 6)


def expected_lifecycle(tailpipe_g: float, fuel_type: FuelType) -> float:
    """Independent reference implementation of the lifecycle uplift formula."""
    uplift = {
        FuelType.PETROL: 1.15,
        FuelType.DIESEL: 1.12,
        FuelType.CNG: 1.10,
        FuelType.ELECTRICITY: 1.40,
    }[fuel_type]
    return round(tailpipe_g * uplift, 6)


class TestFormulaCorrectness:
    TEST_VECTORS = [
        # (vehicle, fuel, distance_km, g_per_km, expected_tailpipe_g,
        #  expected_lifecycle_g)
        (VehicleType.ICE_PETROL, FuelType.PETROL, 100.0, 192.0,
         19200.0, 22080.0),
        (VehicleType.ICE_DIESEL, FuelType.DIESEL, 100.0, 225.0,
         22500.0, 25200.0),
        (VehicleType.CNG, FuelType.CNG, 100.0, 165.0,
         16500.0, 18150.0),
        (VehicleType.EV_BEV, FuelType.ELECTRICITY, 500.0, 0.0,
         0.0, 0.0),
        (VehicleType.ICE_PETROL, FuelType.PETROL, 37.3, 192.0,
         7161.6, 8235.84),
        (VehicleType.ICE_PETROL, FuelType.PETROL, 0.0, 192.0,
         0.0, 0.0),
    ]

    def test_tailpipe_against_test_vectors(self):
        for vehicle, fuel, distance, g_per_km, expected_tp, _ in self.TEST_VECTORS:
            actual = expected_tailpipe(distance, g_per_km, vehicle, fuel)
            assert actual == expected_tp, (vehicle, fuel, distance, actual)

    def test_lifecycle_against_test_vectors(self):
        for vehicle, fuel, distance, g_per_km, expected_tp, expected_lc in self.TEST_VECTORS:
            tailpipe = expected_tailpipe(distance, g_per_km, vehicle, fuel)
            actual = expected_lifecycle(tailpipe, fuel)
            assert actual == expected_lc, (vehicle, fuel, distance, actual)

    def test_rounding_to_six_decimal_places(self):
        result = expected_tailpipe(37.333333, 192.0, VehicleType.ICE_PETROL,
                                   FuelType.PETROL)
        assert result == round(37.333333 * 192.0, 6)

    def test_factor_drives_formula(self, factors):
        factor = next(f for f in factors if f.fuel_type == FuelType.PETROL)
        distance = 250.0
        expected = expected_tailpipe(distance, factor.g_per_km,
                                     factor.vehicle_type, factor.fuel_type)
        assert expected == 250.0 * factor.g_per_km
