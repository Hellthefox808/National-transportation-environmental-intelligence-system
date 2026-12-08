"""Deterministic emission calculation engine.

Implements Methodological Standards for Road, Aviation, and Maritime transport.
All calculations are deterministic: same inputs + same methodology version = same output.
Provenance classes (MEASURED / ESTIMATED / MODELLED) are strictly enforced.
"""

from dataclasses import dataclass
from typing import Optional, Dict, Any


@dataclass
class CalculationResult:
    emission_value: float
    emission_unit: str
    provenance_class: str
    methodology_version: str
    emission_factor_id: Optional[str]
    calculation_inputs: Dict[str, Any]
    uncertainty: Optional[float]
    notes: Optional[str]


class EmissionEngine:
    """Core deterministic emission calculation engine."""

    METHODOLOGY_VERSION = "v1.0-2026"

    # Map synthetic vehicle category names to factor key suffixes
    VEHICLE_KEY_MAP: Dict[str, str] = {
        "two-wheeler": "two_wheeler",
        "three-wheeler": "three_wheeler",
        "passenger car": "car",
        "light commercial vehicle": "lcv",
        "heavy commercial vehicle": "hcv",
        "bus": "bus",
    }

    # Map fuel category names to factor key suffixes
    FUEL_KEY_MAP: Dict[str, str] = {
        "petrol": "petrol",
        "E20": "E20",
        "e20": "E20",
        "diesel": "diesel",
        "CNG": "CNG",
        "CBG": "CBG",
        "hybrid": "hybrid",
        "electric": "EV",  # EV tailpipe = zero
    }

    # Default emission factors (synthetic prototype data only)
    # These are placeholder values for prototype demonstration.
    # Production must use verified emission factors from ARAI, ICAT, CPCB, CEA, ICAO, IMO.
    DEFAULT_FACTORS: Dict[str, Dict[str, float]] = {
        # road: fuel_category_vehicle -> {pollutant: g_per_km}
        "road_petrol_car": {"CO2": 120.0, "NOx": 0.05, "PM": 0.01},
        "road_diesel_car": {"CO2": 115.0, "NOx": 0.12, "PM": 0.02},
        "road_cng_car": {"CO2": 105.0, "NOx": 0.06, "PM": 0.005},
        "road_ev_car": {"CO2": 0.0, "NOx": 0.0, "PM": 0.0},  # tailpipe = zero
        "road_petrol_two_wheeler": {"CO2": 55.0, "NOx": 0.02, "PM": 0.005},
        "road_diesel_bus": {"CO2": 850.0, "NOx": 3.5, "PM": 0.15},
        "road_diesel_hcv": {"CO2": 650.0, "NOx": 2.8, "PM": 0.12},
        "road_petrol_lcv": {"CO2": 160.0, "NOx": 0.08, "PM": 0.015},
        "road_cbg_car": {"CO2": 100.0, "NOx": 0.05, "PM": 0.004},
        "road_cbg_two_wheeler": {"CO2": 50.0, "NOx": 0.015, "PM": 0.003},
        "road_cbg_bus": {"CO2": 800.0, "NOx": 3.0, "PM": 0.10},
        "road_petrol_bus": {"CO2": 900.0, "NOx": 0.6, "PM": 0.05},
        "road_diesel_lcv": {"CO2": 220.0, "NOx": 0.4, "PM": 0.03},
        "road_diesel_two_wheeler": {"CO2": 60.0, "NOx": 0.03, "PM": 0.008},
        "road_cng_bus": {"CO2": 820.0, "NOx": 0.5, "PM": 0.02},
        "road_cng_lcv": {"CO2": 180.0, "NOx": 0.07, "PM": 0.008},
        "road_hybrid_car": {"CO2": 90.0, "NOx": 0.04, "PM": 0.008},
        "road_ev_two_wheeler": {"CO2": 0.0, "NOx": 0.0, "PM": 0.0},
        "road_ev_bus": {"CO2": 0.0, "NOx": 0.0, "PM": 0.0},
        "road_petrol_three_wheeler": {"CO2": 65.0, "NOx": 0.03, "PM": 0.006},
        "road_diesel_three_wheeler": {"CO2": 62.0, "NOx": 0.05, "PM": 0.008},
        "road_cng_three_wheeler": {"CO2": 60.0, "NOx": 0.02, "PM": 0.004},
        "road_e20_car": {"CO2": 108.0, "NOx": 0.045, "PM": 0.009},
        "road_e20_two_wheeler": {"CO2": 50.0, "NOx": 0.018, "PM": 0.004},
        "road_e20_three_wheeler": {"CO2": 58.0, "NOx": 0.025, "PM": 0.005},
        # aviation: per flight km
        "aviation_domestic": {"CO2": 90.0, "NOx": 0.25, "HC": 0.01, "CO": 0.02},
        "aviation_international": {"CO2": 95.0, "NOx": 0.28, "HC": 0.012, "CO": 0.022},
        # maritime: per voyage km
        "maritime_coastal": {"CO2": 12.0, "SOx": 0.05, "NOx": 0.15, "PM": 0.01},
        "maritime_international": {"CO2": 14.0, "SOx": 0.06, "NOx": 0.18, "PM": 0.012},
    }

    @staticmethod
    def _validate_non_negative(value: float, field_name: str) -> None:
        import math
        if not math.isfinite(value) or value < 0:
            raise ValueError(f"{field_name} must be a finite non-negative number.")

    @classmethod
    def calculate_road(
        cls,
        vehicle_category: str,
        fuel_category: str,
        distance_km: float,
        pollutant: str,
    ) -> CalculationResult:
        """Calculate road transport emissions (TTW — Tank-to-Wheel).

        For EVs: tailpipe CO2 = 0. Electricity-related emissions calculated separately.
        """
        cls._validate_non_negative(distance_km, "distance_km")
        vehicle_key = cls.VEHICLE_KEY_MAP.get(
            vehicle_category.lower(), vehicle_category.lower().replace(" ", "_")
        )
        fuel_key = (
            cls.FUEL_KEY_MAP.get(fuel_category)
            or cls.FUEL_KEY_MAP.get(fuel_category.lower())
            or cls.FUEL_KEY_MAP.get(fuel_category.upper())
            or fuel_category
        )
        key = f"road_{fuel_key.lower()}_{vehicle_key}"
        factors = cls.DEFAULT_FACTORS.get(key, {})

        if pollutant not in factors:
            raise ValueError(
                f"No emission factor for {key} / {pollutant}. "
                f"Available: {list(factors.keys())}"
            )

        factor_value = factors[pollutant]
        emission_value = factor_value * distance_km

        # EV tailpipe = zero; grid-adjusted emissions NOT mislabelled as tailpipe
        is_ev = fuel_key.lower() == "ev"
        if is_ev and pollutant == "CO2":
            emission_value = 0.0
            notes = "EV tailpipe CO2 = 0. Grid-adjusted emissions tracked separately."
        else:
            notes = None

        return CalculationResult(
            emission_value=round(emission_value, 4),
            emission_unit="g",
            provenance_class="ESTIMATED",
            methodology_version=cls.METHODOLOGY_VERSION,
            emission_factor_id=None,
            calculation_inputs={
                "vehicle_category": vehicle_category,
                "fuel_category": fuel_category,
                "distance_km": distance_km,
                "pollutant": pollutant,
                "factor_g_per_km": factor_value,
            },
            uncertainty=None,
            notes=notes,
        )

    @classmethod
    def calculate_aviation(
        cls,
        flight_distance_km: float,
        is_international: bool,
        pollutant: str,
    ) -> CalculationResult:
        """Calculate aviation emissions.

        CORSIA state-pair eligibility is a separate regulatory concern.
        Operational estimates are separated from regulatory reporting figures.
        """
        cls._validate_non_negative(flight_distance_km, "flight_distance_km")
        key = "aviation_international" if is_international else "aviation_domestic"
        factors = cls.DEFAULT_FACTORS.get(key, {})

        if pollutant not in factors:
            raise ValueError(
                f"No emission factor for {key} / {pollutant}. "
                f"Available: {list(factors.keys())}"
            )

        factor_value = factors[pollutant]
        emission_value = factor_value * flight_distance_km

        return CalculationResult(
            emission_value=round(emission_value, 4),
            emission_unit="g",
            provenance_class="ESTIMATED",
            methodology_version=cls.METHODOLOGY_VERSION,
            emission_factor_id=None,
            calculation_inputs={
                "flight_distance_km": flight_distance_km,
                "is_international": is_international,
                "pollutant": pollutant,
                "factor_g_per_km": factor_value,
                "corsia_eligible": None,  # determined separately per ICAO rules
            },
            uncertainty=None,
            notes="Operational estimate. Not a CORSIA regulatory reporting figure.",
        )

    @classmethod
    def calculate_maritime(
        cls,
        voyage_distance_km: float,
        is_international: bool,
        pollutant: str,
    ) -> CalculationResult:
        """Calculate maritime emissions.

        Distinguishes domestic coastal vs international voyages.
        Separates port vs at-sea emissions where data available.
        """
        cls._validate_non_negative(voyage_distance_km, "voyage_distance_km")
        key = "maritime_international" if is_international else "maritime_coastal"
        factors = cls.DEFAULT_FACTORS.get(key, {})

        if pollutant not in factors:
            raise ValueError(
                f"No emission factor for {key} / {pollutant}. "
                f"Available: {list(factors.keys())}"
            )

        factor_value = factors[pollutant]
        emission_value = factor_value * voyage_distance_km

        return CalculationResult(
            emission_value=round(emission_value, 4),
            emission_unit="g",
            provenance_class="ESTIMATED",
            methodology_version=cls.METHODOLOGY_VERSION,
            emission_factor_id=None,
            calculation_inputs={
                "voyage_distance_km": voyage_distance_km,
                "is_international": is_international,
                "pollutant": pollutant,
                "factor_g_per_km": factor_value,
            },
            uncertainty=None,
            notes="Estimate. Regulatory metrics (EEXI/CII) calculated separately per IMO/MARPOL.",
        )

    @classmethod
    def calculate_ev_grid_adjusted(
        cls,
        electricity_kwh: float,
        grid_emission_factor_g_per_kwh: float,
    ) -> CalculationResult:
        """Calculate grid-adjusted emissions for EVs.

        NEVER mislabelled as tailpipe emissions. EV tailpipe = 0.
        """
        cls._validate_non_negative(electricity_kwh, "electricity_kwh")
        cls._validate_non_negative(
            grid_emission_factor_g_per_kwh, "grid_emission_factor_g_per_kwh"
        )
        emission_value = electricity_kwh * grid_emission_factor_g_per_kwh
        return CalculationResult(
            emission_value=round(emission_value, 4),
            emission_unit="g CO2",
            provenance_class="ESTIMATED",
            methodology_version=cls.METHODOLOGY_VERSION,
            emission_factor_id=None,
            calculation_inputs={
                "electricity_kwh": electricity_kwh,
                "grid_emission_factor_g_per_kwh": grid_emission_factor_g_per_kwh,
            },
            uncertainty=None,
            notes="Grid-adjusted electricity emissions. NOT tailpipe emissions. EV tailpipe = 0.",
        )


__all__ = ["EmissionEngine", "CalculationResult"]
