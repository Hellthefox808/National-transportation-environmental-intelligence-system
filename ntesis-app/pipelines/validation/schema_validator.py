"""JSON Schema validation for NTEIS ingestion records.

Validates road / aviation / maritime emission records against their
data/schemas/*.json schemas. Uses ``jsonschema`` when available and falls back
to a lightweight structural validator otherwise, keeping the pipeline runnable
in minimal environments.
"""

from __future__ import annotations

import json
import logging
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import get_logger, SOURCE_DATASET

logger = get_logger("nteis.validation.schema_validator")

_SCHEMA_CACHE: Dict[str, Dict[str, Any]] = {}


def _load_schema(schema_path: str | Path) -> Dict[str, Any]:
    """Load and cache a JSON schema from disk."""
    path = Path(schema_path)
    key = str(path.resolve())
    if key in _SCHEMA_CACHE:
        return _SCHEMA_CACHE[key]
    with path.open("r", encoding="utf-8") as fh:
        schema = json.load(fh)
    _SCHEMA_CACHE[key] = schema
    return schema


@dataclass
class ValidationResult:
    """Result of validating a single record against a schema."""

    valid: bool
    schema_uri: str
    errors: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "valid": self.valid,
            "schema_uri": self.schema_uri,
            "errors": self.errors,
            "warnings": self.warnings,
        }


class SchemaValidator:
    """Validates ingestion records against JSON Schema."""

    def __init__(self, schema_uri: str):
        self.schema_uri = schema_uri
        self.schema = _load_schema(schema_uri)
        self._jsonschema_available = self._probe_jsonschema()

    def _probe_jsonschema(self) -> bool:
        try:
            import jsonschema  # type: ignore
            return True
        except Exception:
            return False

    def validate(self, record: Dict[str, Any]) -> ValidationResult:
        """Validate a single record against the configured schema.

        Returns a ValidationResult. When jsonschema is unavailable a structural
        check (required fields, types, enums) is performed instead.
        """
        errors: List[str] = []
        warnings: List[str] = []

        if self._jsonschema_available:
            import jsonschema  # type: ignore
            try:
                jsonschema.validate(instance=record, schema=self.schema)
            except jsonschema.ValidationError as exc:
                errors.append(
                    f"{exc.message} (path: {'/'.join(str(p) for p in exc.absolute_path) or 'root'})"
                )
            except jsonschema.SchemaError as exc:
                errors.append(f"Invalid schema: {exc.message}")
        else:
            errors = self._structural_validate(record)

        # Cross-cutting warnings independent of the schema engine.
        if record.get("fuel_category") == "electric" and record.get("pollutant") == "CO2":
            if record.get("emission_value") not in (0, 0.0, None):
                warnings.append(
                    "EV tailpipe CO2 should be zero; grid-adjusted emissions "
                    "must be tracked separately."
                )

        return ValidationResult(
            valid=len(errors) == 0,
            schema_uri=self.schema_uri,
            errors=errors,
            warnings=warnings,
        )

    def validate_batch(
        self, records: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        """Validate a batch of records.

        Returns a summary dict with per-record results and aggregate counts.
        """
        results = [self.validate(r) for r in records]
        valid = sum(1 for r in results if r.valid)
        invalid = len(results) - valid
        return {
            "schema_uri": self.schema_uri,
            "total": len(results),
            "valid": valid,
            "invalid": invalid,
            "results": [r.to_dict() for r in results],
        }

    def _structural_validate(self, record: Dict[str, Any]) -> List[str]:
        """Lightweight structural validation without jsonschema."""
        errors: List[str] = []
        schema = self.schema
        required = schema.get("required", [])
        props = schema.get("properties", {})

        for field_name in required:
            if field_name not in record or record[field_name] is None:
                errors.append(f"Missing required field: {field_name}")

        for field_name, value in record.items():
            if field_name not in props:
                if schema.get("additionalProperties") is False:
                    errors.append(f"Unexpected field: {field_name}")
                continue
            prop = props[field_name]
            if value is None:
                continue
            expected_type = prop.get("type")
            if expected_type and not self._type_check(value, expected_type):
                errors.append(
                    f"Field '{field_name}' expected {expected_type}, "
                    f"got {type(value).__name__}"
                )
            enum_values = prop.get("enum")
            if enum_values is not None and value not in enum_values:
                errors.append(
                    f"Field '{field_name}' value {value!r} not in {enum_values}"
                )
            minimum = prop.get("minimum")
            if minimum is not None and isinstance(value, (int, float)) and value < minimum:
                errors.append(f"Field '{field_name}' value {value} below minimum {minimum}")
            pattern = prop.get("pattern")
            if pattern and isinstance(value, str):
                import re

                if not re.match(pattern, value):
                    errors.append(f"Field '{field_name}' value {value!r} does not match {pattern}")
            const = prop.get("const")
            if const is not None and value != const:
                errors.append(f"Field '{field_name}' must equal {const!r}, got {value!r}")

        return errors

    @staticmethod
    def _type_check(value: Any, expected_type: str) -> bool:
        type_map = {
            "string": str,
            "number": (int, float),
            "integer": int,
            "boolean": bool,
            "object": dict,
            "array": list,
        }
        expected = type_map.get(expected_type)
        if expected is None:
            return True
        if expected_type == "number":
            return isinstance(value, (int, float)) and not isinstance(value, bool)
        return isinstance(value, expected)


def validate_record(
    record: Dict[str, Any], schema_uri: str
) -> ValidationResult:
    """Convenience: validate a single record against a schema URI."""
    return SchemaValidator(schema_uri).validate(record)


__all__ = ["SchemaValidator", "ValidationResult", "validate_record"]
