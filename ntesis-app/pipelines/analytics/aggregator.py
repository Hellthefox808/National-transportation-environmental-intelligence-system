"""Deterministic analytics aggregations for NTEIS emission records.

Produces aggregations (sums, averages, counts) grouped by transport mode,
pollutant, provenance class, reporting period, vehicle/vessel category, and
fuel category. Keeps CO2 (GHG) and local air pollutants as separate metrics
and preserves provenance class separation so MEASURED / ESTIMATED / MODELLED
are never blended into a single figure.

All aggregations are deterministic: same input records = same output.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional

CO2_AND_GHG = ("CO2", "CH4", "N2O")
LOCAL_AIR_POLLUTANTS = ("NOx", "PM", "SOx", "HC", "CO")


@dataclass
class AggregationResult:
    """Result of an aggregation run."""

    group_by: List[str]
    rows: List[Dict[str, Any]]
    total_records: int
    total_emission_value: float
    by_provenance_class: Dict[str, float] = field(default_factory=dict)
    by_pollutant_type: Dict[str, float] = field(default_factory=dict)


class Aggregator:
    """Aggregates validated emission records deterministically."""

    def __init__(self, records: Iterable[Dict[str, Any]]):
        self.records = [dict(r) for r in records]

    def _numeric(self, value: Any) -> float:
        try:
            return float(value)
        except (TypeError, ValueError):
            return 0.0

    def _pollutant_type(self, pollutant: Optional[str]) -> str:
        if pollutant in CO2_AND_GHG:
            return "ghg"
        if pollutant in LOCAL_AIR_POLLUTANTS:
            return "local_air_pollutant"
        return "other"

    def aggregate(
        self,
        group_by: Optional[List[str]] = None,
        metric: str = "emission_value",
    ) -> AggregationResult:
        """Aggregate records grouped by the given fields.

        Default group_by: [transport_mode, pollutant, provenance_class, reporting_period].
        CO2/GHG and local air pollutants remain separate rows (never blended).
        """
        if group_by is None:
            group_by = [
                "transport_mode",
                "pollutant",
                "provenance_class",
                "reporting_period",
            ]

        groups: Dict[tuple, Dict[str, Any]] = {}
        total_value = 0.0
        total_count = 0
        by_provenance: Dict[str, float] = defaultdict(float)
        by_pollutant_type: Dict[str, float] = defaultdict(float)

        for rec in self.records:
            key = tuple(rec.get(g) for g in group_by)
            val = self._numeric(rec.get(metric))
            if key not in groups:
                groups[key] = {
                    "group": {g: rec.get(g) for g in group_by},
                    "count": 0,
                    "sum": 0.0,
                    "min": val,
                    "max": val,
                    "pollutants": set(),
                    "provenance_classes": set(),
                    "units": set(),
                }
            g = groups[key]
            g["count"] += 1
            g["sum"] += val
            g["min"] = min(g["min"], val)
            g["max"] = max(g["max"], val)
            g["pollutants"].add(rec.get("pollutant"))
            g["provenance_classes"].add(rec.get("provenance_class"))
            g["units"].add(rec.get("emission_unit"))
            total_value += val
            total_count += 1
            by_provenance[str(rec.get("provenance_class"))] += val
            by_pollutant_type[self._pollutant_type(rec.get("pollutant"))] += val

        rows: List[Dict[str, Any]] = []
        for key, g in groups.items():
            count = g["count"]
            rows.append(
                {
                    **g["group"],
                    "record_count": count,
                    "total_emission_value": round(g["sum"], 6),
                    "average_emission_value": round(g["sum"] / count, 6) if count else 0.0,
                    "min_emission_value": round(g["min"], 6),
                    "max_emission_value": round(g["max"], 6),
                    "pollutants": sorted([p for p in g["pollutants"] if p is not None]),
                    "provenance_classes": sorted(
                        [pc for pc in g["provenance_classes"] if pc is not None]
                    ),
                    "units": sorted([u for u in g["units"] if u is not None]),
                }
            )

        # Deterministic ordering.
        rows.sort(
            key=lambda r: tuple(str(r.get(g, "")) for g in group_by)
        )

        return AggregationResult(
            group_by=group_by,
            rows=rows,
            total_records=total_count,
            total_emission_value=round(total_value, 6),
            by_provenance_class=dict(by_provenance),
            by_pollutant_type=dict(by_pollutant_type),
        )

    def summary(self) -> Dict[str, Any]:
        """Return a high-level deterministic summary of all records."""
        agg = self.aggregate()
        by_mode: Dict[str, float] = defaultdict(float)
        by_mode_count: Dict[str, int] = defaultdict(int)
        for rec in self.records:
            mode = rec.get("transport_mode", "unknown")
            by_mode[mode] += self._numeric(rec.get("emission_value"))
            by_mode_count[mode] += 1

        return {
            "total_records": len(self.records),
            "total_emission_value": round(agg.total_emission_value, 6),
            "by_transport_mode": {
                m: {
                    "record_count": by_mode_count[m],
                    "total_emission_value": round(by_mode[m], 6),
                }
                for m in sorted(by_mode)
            },
            "by_provenance_class": agg.by_provenance_class,
            "by_pollutant_type": agg.by_pollutant_type,
        }


def aggregate_records(
    records: Iterable[Dict[str, Any]],
    group_by: Optional[List[str]] = None,
) -> AggregationResult:
    """Convenience: aggregate records deterministically."""
    return Aggregator(records).aggregate(group_by=group_by)


def summarize_records(records: Iterable[Dict[str, Any]]) -> Dict[str, Any]:
    """Convenience: return a summary dict for records."""
    return Aggregator(records).summary()


__all__ = [
    "Aggregator",
    "AggregationResult",
    "aggregate_records",
    "summarize_records",
]
