"""Unit conversion validation tests (scientific-validation).

Acceptance criteria:
- Distance conversions (km<->miles) accurate to tolerance.
- Mass conversions (g<->kg<->tonnes) accurate.
- Emission intensity conversions (g/km to g/mile, kg/km) accurate.
- Round-trip conversions preserve value within tolerance.
"""
from __future__ import annotations

import pytest

KM_PER_MILE = 1.609344
G_PER_KG = 1000.0
KG_PER_TONNE = 1000.0
TOLERANCE = 1e-9


def km_to_miles(km: float) -> float:
    return km / KM_PER_MILE


def miles_to_km(miles: float) -> float:
    return miles * KM_PER_MILE


def g_to_kg(g: float) -> float:
    return g / G_PER_KG


def kg_to_g(kg: float) -> float:
    return kg * G_PER_KG


def g_to_tonnes(g: float) -> float:
    return g / (G_PER_KG * KG_PER_TONNE)


def tonnes_to_g(tonnes: float) -> float:
    return tonnes * G_PER_KG * KG_PER_TONNE


def g_per_km_to_g_per_mile(g_per_km: float) -> float:
    return g_per_km * KM_PER_MILE


def g_per_km_to_kg_per_km(g_per_km: float) -> float:
    return g_per_km / G_PER_KG


class TestUnitConversion:
    def test_km_to_miles_known_value(self):
        # 1 mile = 1.609344 km exactly.
        assert abs(km_to_miles(KM_PER_MILE) - 1.0) < TOLERANCE

    def test_miles_to_km_known_value(self):
        assert abs(miles_to_km(1.0) - KM_PER_MILE) < TOLERANCE

    def test_round_trip_km_miles_km(self):
        km = 123.456
        assert abs(miles_to_km(km_to_miles(km)) - km) < TOLERANCE

    def test_g_to_kg_and_back(self):
        g = 28800.0
        assert abs(kg_to_g(g_to_kg(g)) - g) < TOLERANCE

    def test_g_to_tonnes(self):
        # 1000 kg = 1 tonne = 1,000,000 g.
        assert abs(g_to_tonnes(1_000_000.0) - 1.0) < TOLERANCE
        assert abs(tonnes_to_g(1.0) - 1_000_000.0) < TOLERANCE

    def test_g_per_km_to_g_per_mile(self):
        # 192 g/km * 1.609344 = 308.994048 g/mile.
        expected = 192.0 * KM_PER_MILE
        assert abs(g_per_km_to_g_per_mile(192.0) - expected) < TOLERANCE

    def test_g_per_km_to_kg_per_km(self):
        assert abs(g_per_km_to_kg_per_km(192.0) - 0.192) < TOLERANCE

    def test_emission_after_unit_conversion_preserved(self):
        # 100 km * 192 g/km = 19200 g = 19.2 kg = 0.0192 tonne.
        distance_km = 100.0
        g_per_km = 192.0
        total_g = distance_km * g_per_km
        assert abs(total_g - 19200.0) < TOLERANCE
        assert abs(g_to_kg(total_g) - 19.2) < TOLERANCE
        assert abs(g_to_tonnes(total_g) - 0.0192) < TOLERANCE
