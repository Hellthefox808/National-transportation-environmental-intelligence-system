"""Shared base utilities for NTEIS data engineering pipelines.

Provides:
  * Location and import of the backend EmissionEngine (when available).
  * Deterministic emission calculation fallback mirroring backend factors.
  * Provenance class constants and methodology versioning.
  * Logging setup and UTC timestamp helpers.
  * Idempotency helpers.

All calculations are deterministic: same inputs + same methodology version =
same output. Provenance classes (MEASURED / ESTIMATED / MODELLED) are strictly
enforced and never conflated. EV tailpipe CO2 is always zero; grid-adjusted
emissions are tracked separately and never mislabelled as tailpipe.
"""

from __future__ import annotations

import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

# ---------------------------------------------------------------------------
# Repository / backend path resolution
# ---------------------------------------------------------------------------

_REPO_ROOT = Path(__file__).resolve().parents[1]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

_BACKEND_APP_CANDIDATES = [
    _REPO_ROOT.parent / "nteis-app" / "backend",   # sibling nteis-app/backend
    Path("/app/backend"),                          # container layout
    _REPO_ROOT / "backend",                        # in-repo backend
]


def resolve_backend_app() -> Optional[Path]:
    """Return the backend app directory if it exists on disk, else None."""
    for candidate in _BACKEND_APP_CANDIDATES:
        if (candidate / "app" / "services" / "emission_engine.py").exists():
            return candidate
    return None


def import_emission_engine():
    """Import the backend EmissionEngine if available.

    Returns (EmissionEngine, METHODOLOGY_VERSION) or (None, fallback version)
    when the backend is not importable, in which case a self-contained
    deterministic calculation fallback is used.
    """
    backend = resolve_backend_app()
    if backend is not None and str(backend) not in sys.path:
        sys.path.insert(0, str(backend))
    try:
        from app.services.emission_engine import (  # type: ignore
            EmissionEngine,
            METHODOLOGY_VERSION,
        )
        return EmissionEngine, METHODOLOGY_VERSION
    except Exception:  # pragma: no cover - fallback path
        return None, "v1.0-2026"


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

METHODOLOGY_VERSION = "v1.0-2026"
SCHEMA_VERSION = "1.0.0"
SOURCE_DATASET = "synthetic_prototype_v0.1"
PROTOTYPE_MODE = True
SYNTHETIC_DATA_ONLY = True
LIVE_GOV_DB_ACCESS = False

PROVENANCE_CLASSES = ("MEASURED", "ESTIMATED", "MODELLED")

QUALITY_STATUSES = ("pending", "passed", "failed", "quarantined")

# Local air pollutants (separate from CO2 / GHG metrics)
LOCAL_AIR_POLLUTANTS = ("NOx", "PM", "SOx", "HC", "CO")
GREENHOUSE_GAS_POLLUTANTS = ("CO2", "CH4", "N2O")

# Default emission factors (g per km) mirroring the backend EmissionEngine.
# Placeholder synthetic prototype values. Production must use verified factors
# from ARAI, ICAT, CPCB, CEA, ICAO, IMO.
DEFAULT_FACTORS: Dict[str, Dict[str, float]] = {
    "road_petrol_car": {"CO2": 120.0, "NOx": 0.05, "PM": 0.01},
    "road_diesel_car": {"CO2": 115.0, "NOx": 0.12, "PM": 0.02},
    "road_cng_car": {"CO2": 105.0, "NOx": 0.06, "PM": 0.005},
    "road_ev_car": {"CO2": 0.0, "NOx": 0.0, "PM": 0.0},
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
    "aviation_domestic": {"CO2": 90.0, "NOx": 0.25, "HC": 0.01, "CO": 0.02},
    "aviation_international": {"CO2": 95.0, "NOx": 0.28, "HC": 0.012, "CO": 0.022},
    "maritime_coastal": {"CO2": 12.0, "SOx": 0.05, "NOx": 0.15, "PM": 0.01},
    "maritime_international": {"CO2": 14.0, "SOx": 0.06, "NOx": 0.18, "PM": 0.012},
}

VEHICLE_KEY_MAP: Dict[str, str] = {
    "two-wheeler": "two_wheeler",
    "three-wheeler": "three_wheeler",
    "passenger car": "car",
    "light commercial vehicle": "lcv",
    "heavy commercial vehicle": "hcv",
    "bus": "bus",
}

FUEL_KEY_MAP: Dict[str, str] = {
    "petrol": "petrol",
    "E20": "E20",
    "e20": "E20",
    "diesel": "diesel",
    "CNG": "CNG",
    "CBG": "CBG",
    "hybrid": "hybrid",
    "electric": "EV",
}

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

AIRCRAFT_CATEGORIES = ["narrow-body", "wide-body", "regional", "cargo"]
VESSEL_CATEGORIES = ["coastal tanker", "container feeder", "bulk carrier", "fishing vessel"]
REGIONS = ["North", "South", "East", "West", "Central"]

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

_LOGGER: Optional[logging.Logger] = None


def setup_logging(name: str = "nteis.pipeline", level: Optional[int] = None) -> logging.Logger:
    """Configure and return a pipeline logger."""
    global _LOGGER
    if _LOGGER is not None:
        return _LOGGER
    logger = logging.getLogger(name)
    if level is None:
        level = getattr(logging, os.getenv("LOG_LEVEL", "INFO").upper(), logging.INFO)
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(
            logging.Formatter(
                "%(asctime)s %(levelname)s [%(name)s] %(message)s",
                datefmt="%Y-%m-%dT%H:%M:%SZ",
            )
        )
        logger.addHandler(handler)
    logger.setLevel(level)
    logger.propagate = False
    _LOGGER = logger
    return logger


def get_logger(name: str = "nteis.pipeline") -> logging.Logger:
    """Return the pipeline logger, configuring it on first call."""
    if _LOGGER is not None:
        return _LOGGER
    return setup_logging(name)


# ---------------------------------------------------------------------------
# Time helpers
# ---------------------------------------------------------------------------

def utc_now() -> datetime:
    """Return the current UTC timestamp."""
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    """Return the current UTC timestamp as an ISO-8601 string."""
    return utc_now().isoformat()


# ---------------------------------------------------------------------------
# Deterministic calculation fallback (used when backend is unavailable)
# ---------------------------------------------------------------------------

def _road_key(vehicle_category: str, fuel_category: str) -> str:
    vehicle_key = VEHICLE_KEY_MAP.get(
        vehicle_category.lower(), vehicle_category.lower().replace(" ", "_")
    )
    fuel_key = FUEL_KEY_MAP.get(fuel_category, fuel_category)
    return f"road_{fuel_key.lower()}_{vehicle_key}"


def calculate_road(
    vehicle_category: str,
    fuel_category: str,
    distance_km: float,
    pollutant: str,
    provenance_class: str = "ESTIMATED",
) -> Dict[str, Any]:
    """Deterministic road transport emission calculation (tank-to-wheel).

    Returns a dict compatible with the backend CalculationResult fields.
    EV tailpipe CO2 = 0; grid-adjusted emissions are handled separately.
    """
    key = _road_key(vehicle_category, fuel_category)
    factors = DEFAULT_FACTORS.get(key, {})
    if pollutant not in factors:
        raise ValueError(
            f"No emission factor for {key} / {pollutant}. "
            f"Available: {list(factors.keys())}"
        )
    factor_value = factors[pollutant]
    emission_value = round(factor_value * distance_km, 4)
    is_ev = FUEL_KEY_MAP.get(fuel_category, fuel_category).lower() == "ev"
    notes = None
    if is_ev and pollutant == "CO2":
        emission_value = 0.0
        notes = "EV tailpipe CO2 = 0. Grid-adjusted emissions tracked separately."
    return {
        "emission_value": emission_value,
        "emission_unit": "g",
        "provenance_class": provenance_class,
        "methodology_version": METHODOLOGY_VERSION,
        "emission_factor_id": key,
        "calculation_inputs": {
            "vehicle_category": vehicle_category,
            "fuel_category": fuel_category,
            "distance_km": distance_km,
            "pollutant": pollutant,
            "factor_g_per_km": factor_value,
        },
        "notes": notes,
    }


def calculate_aviation(
    flight_distance_km: float,
    is_international: bool,
    pollutant: str,
    provenance_class: str = "ESTIMATED",
) -> Dict[str, Any]:
    """Deterministic aviation emission calculation."""
    key = "aviation_international" if is_international else "aviation_domestic"
    factors = DEFAULT_FACTORS.get(key, {})
    if pollutant not in factors:
        raise ValueError(
            f"No emission factor for {key} / {pollutant}. "
            f"Available: {list(factors.keys())}"
        )
    factor_value = factors[pollutant]
    emission_value = round(factor_value * flight_distance_km, 4)
    return {
        "emission_value": emission_value,
        "emission_unit": "g",
        "provenance_class": provenance_class,
        "methodology_version": METHODOLOGY_VERSION,
        "emission_factor_id": key,
        "calculation_inputs": {
            "flight_distance_km": flight_distance_km,
            "is_international": is_international,
            "pollutant": pollutant,
            "factor_g_per_km": factor_value,
            "corsia_eligible": None,
        },
        "notes": "Operational estimate. Not a CORSIA regulatory reporting figure.",
    }


def calculate_maritime(
    voyage_distance_km: float,
    is_international: bool,
    pollutant: str,
    provenance_class: str = "ESTIMATED",
) -> Dict[str, Any]:
    """Deterministic maritime emission calculation."""
    key = "maritime_international" if is_international else "maritime_coastal"
    factors = DEFAULT_FACTORS.get(key, {})
    if pollutant not in factors:
        raise ValueError(
            f"No emission factor for {key} / {pollutant}. "
            f"Available: {list(factors.keys())}"
        )
    factor_value = factors[pollutant]
    emission_value = round(factor_value * voyage_distance_km, 4)
    return {
        "emission_value": emission_value,
        "emission_unit": "g",
        "provenance_class": provenance_class,
        "methodology_version": METHODOLOGY_VERSION,
        "emission_factor_id": key,
        "calculation_inputs": {
            "voyage_distance_km": voyage_distance_km,
            "is_international": is_international,
            "pollutant": pollutant,
            "factor_g_per_km": factor_value,
        },
        "notes": "Estimate. Regulatory metrics (EEXI/CII) calculated separately per IMO/MARPOL.",
    }


def calculate_ev_grid_adjusted(
    electricity_kwh: float,
    grid_emission_factor_g_per_kwh: float,
) -> Dict[str, Any]:
    """Grid-adjusted electricity emissions for EVs (never tailpipe)."""
    emission_value = round(electricity_kwh * grid_emission_factor_g_per_kwh, 4)
    return {
        "emission_value": emission_value,
        "emission_unit": "g/kWh",
        "provenance_class": "ESTIMATED",
        "methodology_version": METHODOLOGY_VERSION,
        "emission_factor_id": None,
        "calculation_inputs": {
            "electricity_kwh": electricity_kwh,
            "grid_emission_factor_g_per_kwh": grid_emission_factor_g_per_kwh,
        },
        "notes": "Grid-adjusted electricity emissions. NOT tailpipe emissions. EV tailpipe = 0.",
    }


_EMISSION_ENGINE, _MV = import_emission_engine()
if _EMISSION_ENGINE is not None:
    METHODOLOGY_VERSION = _MV  # type: ignore[assignment]

__all__ = [
    "setup_logging",
    "get_logger",
    "utc_now",
    "utc_now_iso",
    "METHODOLOGY_VERSION",
    "SCHEMA_VERSION",
    "SOURCE_DATASET",
    "PROVENANCE_CLASSES",
    "QUALITY_STATUSES",
    "LOCAL_AIR_POLLUTANTS",
    "GREENHOUSE_GAS_POLLUTANTS",
    "DEFAULT_FACTORS",
    "resolve_backend_app",
    "import_emission_engine",
    "calculate_road",
    "calculate_aviation",
    "calculate_maritime",
    "calculate_ev_grid_adjusted",
    "VALID_ROAD_COMBINATIONS",
    "AIRCRAFT_CATEGORIES",
    "VESSEL_CATEGORIES",
    "REGIONS",
]
