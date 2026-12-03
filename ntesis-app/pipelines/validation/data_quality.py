"""Data quality checks for NTEIS emission records.

Implements provenance, unit, range, completeness, and quality checks that
extend the validation layer. Every check is deterministic and records are
never silently dropped; failures are reported with a quality status so
downstream consumers can quarantine or rework them.

Checks:
  * provenance class is one of MEASURED / ESTIMATED / MODELLED (never conflated)
  * CO2 and local air pollutants are tracked as separate metrics
  * EV tailpipe CO2 == 0; grid-adjusted emissions tracked separately
  * required provenance fields present and well-formed
  * numeric ranges (distance, fuel consumed, emission value >= 0)
  * reporting period format YYYY-MM
  * calculation timestamp is a valid UTC ISO-8601 datetime
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import (
    get_logger,
    LOCAL_AIR_POLLUTANTS,
    GREENHOUSE_GAS_POLLUTANTS,
    PROVENANCE_CLASSES,
    QUALITY_STATUSES,
    METHODOLOGY_VERSION,
)

logger = get_logger("nteis.validation.data_quality")

_REPORTING_PERIOD_RE = re.compile(r"^\d{4}-\d{2}$")
_ISO_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$"
)


@dataclass
class QualityIssue:
    """A single data quality issue found on a record."""

    code: str
    severity: str  # error | warning | info
    field: str
    message: str
    value: Any = None


@dataclass
class QualityResult:
    """Result of running all data quality checks on a record."""

    record_id: str
    transport_mode: str
    status: str  # passed | failed | quarantined
    issues: List[QualityIssue] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return self.status == "passed"

    @property
    def has_errors(self) -> bool:
        return any(i.severity == "error" for i in self.issues)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "record_id": self.record_id,
            "transport_mode": self.transport_mode,
            "status": self.status,
            "issues": [
                {
                    "code": i.code,
                    "severity": i.severity,
                    "field": i.field,
                    "message": i.message,
                    "value": i.value,
                }
                for i in self.issues
            ],
        }


class DataQualityChecker:
    """Runs provenance, unit, range, and completeness checks on records."""

    def __init__(self, transport_mode: str, methodology_version: str = METHODOLOGY_VERSION):
        self.transport_mode = transport_mode
        self.methodology_version = methodology_version

    def check_record(self, record: Dict[str, Any]) -> QualityResult:
        """Run every quality check against a single record."""
        issues: List[QualityIssue] = []
        record_id = str(
            record.get("record_id") or record.get("source_record_id") or "unknown"
        )

        issues.extend(self._check_provenance(record))
        issues.extend(self._check_required_fields(record))
        issues.extend(self._check_reporting_period(record))
        issues.extend(self._check_calculation_timestamp(record))
        issues.extend(self._check_units(record))
        issues.extend(self._check_numeric_ranges(record))
        issues.extend(self._check_ev_tailpipe(record))
        issues.extend(self._check_pollutant_separation(record))
        issues.extend(self._check_methodology_version(record))

        status = "quarantined" if any(i.severity == "error" for i in issues) else "passed"
        return QualityResult(
            record_id=record_id,
            transport_mode=str(record.get("transport_mode", self.transport_mode)),
            status=status,
            issues=issues,
        )

    def check_batch(self, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Run quality checks on a batch and return an aggregate summary."""
        results = [self.check_record(r) for r in records]
        passed = sum(1 for r in results if r.status == "passed")
        failed = sum(1 for r in results if r.status == "failed")
        quarantined = sum(1 for r in results if r.status == "quarantined")
        return {
            "transport_mode": self.transport_mode,
            "methodology_version": self.methodology_version,
            "total": len(results),
            "passed": passed,
            "failed": failed,
            "quarantined": quarantined,
            "results": [r.to_dict() for r in results],
        }

    # ------------------------------------------------------------------ #
    # Individual checks
    # ------------------------------------------------------------------ #
    def _check_provenance(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        pc = record.get("provenance_class")
        if pc not in PROVENANCE_CLASSES:
            issues.append(
                QualityIssue(
                    code="INVALID_PROVENANCE_CLASS",
                    severity="error",
                    field="provenance_class",
                    message=f"Provenance class {pc!r} is not one of {PROVENANCE_CLASSES}",
                    value=pc,
                )
            )
        return issues

    def _check_required_fields(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        required = [
            "source_record_id",
            "transport_mode",
            "provenance_class",
            "reporting_period",
            "source_dataset",
            "calculation_timestamp",
        ]
        for field_name in required:
            if record.get(field_name) in (None, ""):
                issues.append(
                    QualityIssue(
                        code="MISSING_REQUIRED_FIELD",
                        severity="error",
                        field=field_name,
                        message=f"Required field '{field_name}' is missing or empty",
                    )
                )
        return issues

    def _check_reporting_period(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        period = record.get("reporting_period")
        if period is not None and not _REPORTING_PERIOD_RE.match(str(period)):
            issues.append(
                QualityIssue(
                    code="INVALID_REPORTING_PERIOD",
                    severity="error",
                    field="reporting_period",
                    message=f"Reporting period {period!r} must be YYYY-MM",
                    value=period,
                )
            )
        return issues

    def _check_calculation_timestamp(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        ts = record.get("calculation_timestamp")
        if ts is None:
            return issues
        if isinstance(ts, str) and not _ISO_DATETIME_RE.match(ts):
            try:
                datetime.fromisoformat(ts.replace("Z", "+00:00"))
            except Exception:
                issues.append(
                    QualityIssue(
                        code="INVALID_CALCULATION_TIMESTAMP",
                        severity="error",
                        field="calculation_timestamp",
                        message=f"Calculation timestamp {ts!r} is not a valid UTC ISO-8601 datetime",
                        value=ts,
                    )
                )
        return issues

    def _check_units(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        unit = record.get("emission_unit")
        if unit is None:
            issues.append(
                QualityIssue(
                    code="MISSING_EMISSION_UNIT",
                    severity="warning",
                    field="emission_unit",
                    message="Emission unit is missing",
                )
            )
        return issues

    def _check_numeric_ranges(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        for field_name in ("distance_km", "fuel_consumed_l", "emission_value"):
            value = record.get(field_name)
            if value is None:
                continue
            try:
                numeric = float(value)
            except (TypeError, ValueError):
                issues.append(
                    QualityIssue(
                        code="NON_NUMERIC_VALUE",
                        severity="error",
                        field=field_name,
                        message=f"Field '{field_name}' is not numeric: {value!r}",
                        value=value,
                    )
                )
                continue
            if numeric < 0:
                issues.append(
                    QualityIssue(
                        code="NEGATIVE_VALUE",
                        severity="error",
                        field=field_name,
                        message=f"Field '{field_name}' must be >= 0, got {numeric}",
                        value=value,
                    )
                )
        return issues

    def _check_ev_tailpipe(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        if (
            record.get("fuel_category") == "electric"
            and record.get("pollutant") == "CO2"
            and record.get("emission_value") not in (0, 0.0, None)
        ):
            issues.append(
                QualityIssue(
                    code="EV_TAILPIPE_CO2_NONZERO",
                    severity="error",
                    field="emission_value",
                    message="EV tailpipe CO2 must be 0; grid-adjusted emissions tracked separately",
                    value=record.get("emission_value"),
                )
            )
        return issues

    def _check_pollutant_separation(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        pollutant = record.get("pollutant")
        if pollutant is None:
            return issues
        is_ghg = pollutant in GREENHOUSE_GAS_POLLUTANTS
        is_local = pollutant in LOCAL_AIR_POLLUTANTS
        if not is_ghg and not is_local:
            issues.append(
                QualityIssue(
                    code="UNKNOWN_POLLUTANT_CATEGORY",
                    severity="warning",
                    field="pollutant",
                    message=f"Pollutant {pollutant!r} is not categorised as GHG or local air pollutant",
                    value=pollutant,
                )
            )
        return issues

    def _check_methodology_version(self, record: Dict[str, Any]) -> List[QualityIssue]:
        issues: List[QualityIssue] = []
        mv = record.get("methodology_version")
        if mv is None:
            issues.append(
                QualityIssue(
                    code="MISSING_METHODOLOGY_VERSION",
                    severity="error",
                    field="methodology_version",
                    message="Methodology version (calculation version) is missing for lineage",
                )
            )
        return issues


def check_record(
    record: Dict[str, Any], transport_mode: str
) -> QualityResult:
    """Convenience: run data quality checks on a single record."""
    return DataQualityChecker(transport_mode).check_record(record)


__all__ = [
    "DataQualityChecker",
    "QualityResult",
    "QualityIssue",
    "check_record",
]
