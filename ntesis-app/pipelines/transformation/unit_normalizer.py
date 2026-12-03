"""Unit normalisation for NTEIS emission records.

Converts emission values to canonical units per transport mode so downstream
aggregation and analytics are consistent. Canonical units:

  * Road / aviation / maritime mass pollutants (CO2, NOx, PM, SOx, HC, CO): g/km
  * Fuel-based: g/L
  * Electricity (grid-adjusted EV): g/kWh

Every conversion is deterministic and recorded in the record metadata so the
original unit is never lost (full unit provenance).
"""

from __future__ import annotations

import logging
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import get_logger

logger = get_logger("nteis.transformation.unit_normalizer")

# Conversion factors to canonical g/km (per kilometre of activity).
# KEY: (transport_mode, from_unit) -> multiplier to get g/km
_PER_KM_CONVERSIONS: Dict[Tuple[str, str], float] = {
    ("road", "g/km"): 1.0,
    ("road", "g/mile"): 1.0 / 1.609344,  # 1 mile = 1.609344 km
    ("road", "g/L"): None,  # fuel-based; handled separately
    ("aviation", "g/km"): 1.0,
    ("aviation", "g/pax-km"): 1.0,
    ("aviation", "g/mile"): 1.0 / 1.609344,
    ("maritime", "g/km"): 1.0,
    ("maritime", "g/ton-km"): None,  # requires cargo mass; handled separately
    ("maritime", "g/mile"): 1.0 / 1.609344,
}

# Fuel-based conversions: value (g/L) * fuel_consumed_l / distance_km -> g/km
_FUEL_L_TO_G_PER_KM = "g_per_l_to_g_per_km"

# Electricity: g/kWh stays g/kWh (canonical for grid-adjusted EV).
_ELECTRICITY_UNITS = ("g/kWh", "g/kwh", "g/KWh")


@dataclass
class NormalizationResult:
    """Result of normalising a record's units."""

    record: Dict[str, Any]
    converted: bool
    original_unit: Optional[str]
    canonical_unit: str
    conversion_factor: Optional[float]
    notes: Optional[str]


class UnitNormalizer:
    """Normalises emission record units to canonical form."""

    def __init__(self, transport_mode: str):
        self.transport_mode = transport_mode
        self.canonical_unit = "g/km"

    def normalise(self, record: Dict[str, Any]) -> NormalizationResult:
        """Normalise the emission_value/emission_unit of a record.

        Returns a NormalizationResult with a (possibly mutated) record copy.
        The original unit and conversion factor are preserved in metadata.
        """
        rec = dict(record)
        value = rec.get("emission_value")
        unit = rec.get("emission_unit")
        original_unit = unit
        converted = False
        factor: Optional[float] = None
        notes: Optional[str] = None

        if value is None:
            return NormalizationResult(
                record=rec,
                converted=False,
                original_unit=unit,
                canonical_unit=self.canonical_unit,
                conversion_factor=None,
                notes="No emission_value to normalise",
            )

        # Normalise unit casing.
        unit_norm = str(unit).strip() if unit else ""

        # Electricity / grid-adjusted EV emissions: canonical g/kWh.
        if unit_norm.lower() in _ELECTRICITY_UNITS or rec.get("fuel_category") == "electric":
            rec["emission_unit"] = "g/kWh"
            return NormalizationResult(
                record=rec,
                converted=False,
                original_unit=original_unit,
                canonical_unit="g/kWh",
                conversion_factor=1.0,
                notes="Grid-adjusted electricity emissions (g/kWh); not tailpipe.",
            )

        # Fuel-based (g/L): derive g/km from fuel_consumed_l and distance_km.
        if unit_norm == "g/L":
            fuel_consumed_l = rec.get("fuel_consumed_l")
            distance_km = rec.get("distance_km")
            if fuel_consumed_l is None or distance_km in (None, 0):
                return NormalizationResult(
                    record=rec,
                    converted=False,
                    original_unit=original_unit,
                    canonical_unit=self.canonical_unit,
                    conversion_factor=None,
                    notes="Cannot derive g/km from g/L without fuel_consumed_l and distance_km",
                )
            factor = float(fuel_consumed_l) / float(distance_km)
            rec["emission_value"] = round(float(value) * factor, 6)
            rec["emission_unit"] = "g/km"
            converted = True
            notes = f"Converted g/L to g/km using fuel_consumed_l/distance_km (factor={factor:.6f})"
            self._record_unit_provenance(rec, original_unit, "g/km", factor, notes)
            return NormalizationResult(
                record=rec,
                converted=True,
                original_unit=original_unit,
                canonical_unit="g/km",
                conversion_factor=factor,
                notes=notes,
            )

        # Per-kilometre unit conversions.
        conv = _PER_KM_CONVERSIONS.get((self.transport_mode, unit_norm))
        if conv is not None:
            rec["emission_value"] = round(float(value) * conv, 6)
            rec["emission_unit"] = self.canonical_unit
            converted = conv != 1.0
            factor = conv
            notes = (
                f"Converted {original_unit} to g/km (factor={conv:.6f})" if converted else None
            )
            self._record_unit_provenance(rec, original_unit, "g/km", factor, notes)
            return NormalizationResult(
                record=rec,
                converted=converted,
                original_unit=original_unit,
                canonical_unit="g/km",
                conversion_factor=factor,
                notes=notes,
            )

        # Unknown unit: leave as-is but flag.
        logger.warning(
            "Unknown emission unit %r for transport_mode %s; leaving unchanged",
            unit_norm,
            self.transport_mode,
        )
        return NormalizationResult(
            record=rec,
            converted=False,
            original_unit=original_unit,
            canonical_unit=self.canonical_unit,
            conversion_factor=None,
            notes=f"Unknown unit {unit_norm!r}; left unchanged",
        )

    @staticmethod
    def _record_unit_provenance(
        rec: Dict[str, Any],
        original_unit: Optional[str],
        canonical_unit: str,
        factor: Optional[float],
        notes: Optional[str],
    ) -> None:
        metadata = rec.get("metadata") or {}
        unit_provenance = metadata.get("unit_provenance", [])
        unit_provenance.append(
            {
                "original_unit": original_unit,
                "canonical_unit": canonical_unit,
                "conversion_factor": factor,
                "notes": notes,
            }
        )
        metadata["unit_provenance"] = unit_provenance
        rec["metadata"] = metadata

    def normalise_batch(
        self, records: list[Dict[str, Any]]
    ) -> list[NormalizationResult]:
        """Normalise a batch of records."""
        return [self.normalise(r) for r in records]


def normalise_record(record: Dict[str, Any], transport_mode: str) -> NormalizationResult:
    """Convenience: normalise a single record's units."""
    return UnitNormalizer(transport_mode).normalise(record)


__all__ = [
    "UnitNormalizer",
    "NormalizationResult",
    "normalise_record",
]
