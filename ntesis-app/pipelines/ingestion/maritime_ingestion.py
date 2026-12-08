"""Maritime transport emission ingestion pipeline.

Reads synthetic maritime transport records, validates them against the maritime
JSON schema, runs data quality checks, normalises units, deduplicates
idempotently, and loads them into PostgreSQL with full provenance tracking.

Re-running the pipeline is safe: records are upserted by the idempotency key
(source_record_id + transport_mode) and a PipelineRun lineage record is
written for every execution.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import random
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

_REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import (
    get_logger,
    utc_now_iso,
    METHODOLOGY_VERSION,
    SCHEMA_VERSION,
    SOURCE_DATASET,
    VESSEL_CATEGORIES,
    calculate_maritime,
)
from pipelines._db import make_session, EmissionRecord, PipelineRun
from pipelines.validation.schema_validator import SchemaValidator, ValidationResult
from pipelines.validation.data_quality import DataQualityChecker, QualityResult
from pipelines.transformation.unit_normalizer import UnitNormalizer, NormalizationResult
from pipelines.transformation.deduplicator import Deduplicator, DedupResult

logger = get_logger("nteis.ingestion.maritime_ingestion")

REPO_ROOT = Path(__file__).resolve().parents[2]  # ntesis-app/
CONTRACT_PATH = REPO_ROOT / "data" / "contracts" / "maritime-contract.json"
SCHEMA_PATH = REPO_ROOT / "data" / "schemas" / "maritime-schema.json"
SOURCE_DIR = REPO_ROOT / "data" / "synthetic" / "maritime"
REPORTING_PERIOD = "2026-12"
TRANSPORT_MODE = "maritime"
PIPELINE_NAME = "maritime_ingestion"
MARITIME_POLLUTANTS = ["CO2", "SOx", "NOx"]


def _load_contract() -> Dict[str, Any]:
    with CONTRACT_PATH.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _generate_maritime_records(count: int, seed: int = 42) -> List[Dict[str, Any]]:
    """Deterministically generate synthetic maritime records (fallback when the
    backend synthetic_data module is unavailable)."""
    rng = random.Random(seed)
    records: List[Dict[str, Any]] = []
    for i in range(count):
        vessel_category = rng.choice(VESSEL_CATEGORIES)
        is_international = rng.choice([True, False])
        distance_km = round(rng.uniform(100, 3000), 2)
        pollutant = rng.choice(MARITIME_POLLUTANTS)
        calc = calculate_maritime(
            voyage_distance_km=distance_km,
            is_international=is_international,
            pollutant=pollutant,
        )
        synthetic_imo = f"SYN-IMO-{rng.randint(1000000, 9999999)}"
        records.append(
            {
                "record_id": str(uuid.uuid4()),
                "source_record_id": f"SYN-MAR-{i:06d}",
                "transport_mode": TRANSPORT_MODE,
                "vessel_category": vessel_category,
                "synthetic_imo_id": synthetic_imo,
                "voyage_distance_km": distance_km,
                "is_international": is_international,
                "pollutant": pollutant,
                "emission_value": calc["emission_value"],
                "emission_unit": calc["emission_unit"],
                "provenance_class": calc["provenance_class"],
                "methodology_version": calc["methodology_version"],
                "emission_factor_id": calc["emission_factor_id"],
                "emission_factor_version": METHODOLOGY_VERSION,
                "reporting_period": REPORTING_PERIOD,
                "calculation_timestamp": utc_now_iso(),
                "source_dataset": SOURCE_DATASET,
                "quality_validation_status": "pending",
                "metadata": {
                    "voyage_type": rng.choice(
                        ["domestic_coastal", "international", "port", "at_sea"]
                    ),
                    "synthetic_imo_id": synthetic_imo,
                    "synthetic": True,
                    "generated": True,
                },
                "notes": calc.get("notes"),
            }
        )
    return records


def load_source_records(count: int = 20) -> List[Dict[str, Any]]:
    """Load maritime source records from a JSON file if present, otherwise
    generate a deterministic synthetic dataset."""
    source_file = SOURCE_DIR / "maritime_records.json"
    if source_file.exists():
        logger.info("Loading maritime source records from %s", source_file)
        with source_file.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and "maritime" in data:
            return data["maritime"]
        if isinstance(data, list):
            return data
        return data
    try:
        from app.services.synthetic_data import (  # type: ignore
            generate_synthetic_maritime_record,
        )
        logger.info("Using backend synthetic_data generator for maritime records")
        return [generate_synthetic_maritime_record(i) for i in range(count)]
    except Exception:
        logger.info("Backend synthetic_data unavailable; generating embedded records")
        return _generate_maritime_records(count)


def run(count: int = 20, database_url: Optional[str] = None) -> Dict[str, Any]:
    """Execute the maritime ingestion pipeline end to end."""
    session, engine = make_session(database_url)
    run_uuid = uuid.uuid4()
    run_id = str(run_uuid)
    pipeline_run: Optional[PipelineRun] = None
    summary: Dict[str, Any] = {
        "pipeline": PIPELINE_NAME,
        "transport_mode": TRANSPORT_MODE,
        "run_id": run_id,
        "status": "started",
    }

    try:
        contract = _load_contract()
        schema_uri = str(SCHEMA_PATH)

        validator = SchemaValidator(schema_uri)
        quality_checker = DataQualityChecker(
            transport_mode=TRANSPORT_MODE,
            methodology_version=METHODOLOGY_VERSION,
        )
        normalizer = UnitNormalizer(transport_mode=TRANSPORT_MODE)
        deduplicator = Deduplicator(
            idempotency_keys=["source_record_id", "transport_mode"]
        )

        raw_records = load_source_records(count=count)
        records_read = len(raw_records)
        logger.info("Maritime ingestion: %d source records read", records_read)

        pipeline_run = PipelineRun(
            id=run_uuid,
            pipeline_name=PIPELINE_NAME,
            transport_mode=TRANSPORT_MODE,
            status="started",
            records_read=records_read,
            schema_version=SCHEMA_VERSION,
            methodology_version=METHODOLOGY_VERSION,
            emission_factor_version=METHODOLOGY_VERSION,
            source_dataset=SOURCE_DATASET,
            reporting_period=REPORTING_PERIOD,
            extra_metadata={"contract_id": contract.get("contract_id")},
        )
        session.add(pipeline_run)
        session.commit()

        valid_records: List[Dict[str, Any]] = []
        rejected = 0

        for raw in raw_records:
            schema_result: ValidationResult = validator.validate(raw)
            if not schema_result.valid:
                logger.warning("Schema validation failed for %s: %s",
                               raw.get("source_record_id"), schema_result.errors)
                rejected += 1
                continue

            quality_result: QualityResult = quality_checker.check_record(raw)
            if quality_result.has_errors:
                logger.warning("Quality check failed for %s: %s",
                               raw.get("source_record_id"),
                               [i.message for i in quality_result.issues])
                rejected += 1
                continue

            raw["quality_validation_status"] = quality_result.status
            norm_result: NormalizationResult = normalizer.normalise(raw)
            rec = norm_result.record

            try:
                calc = calculate_maritime(
                    voyage_distance_km=float(
                        rec.get("voyage_distance_km") or rec.get("distance_km") or 0
                    ),
                    is_international=bool(rec.get("is_international", False)),
                    pollutant=rec.get("pollutant"),
                    provenance_class=rec.get("provenance_class", "ESTIMATED"),
                )
                rec["emission_value"] = calc["emission_value"]
                rec["emission_unit"] = calc["emission_unit"]
                rec["methodology_version"] = calc["methodology_version"]
                rec["emission_factor_id"] = calc["emission_factor_id"]
                rec["emission_factor_version"] = METHODOLOGY_VERSION
                if calc.get("notes"):
                    rec["notes"] = calc["notes"]
            except ValueError as exc:
                logger.warning("Calculation failed for %s: %s", raw.get("source_record_id"), exc)
                rejected += 1
                continue

            rec["distance_km"] = rec.get("voyage_distance_km")
            rec["vehicle_category"] = rec.get("vessel_category")
            rec["reporting_period"] = REPORTING_PERIOD
            rec["source_dataset"] = SOURCE_DATASET
            rec["calculation_timestamp"] = utc_now_iso()
            valid_records.append(rec)

        dedup_result: DedupResult = deduplicator.deduplicate(valid_records)
        records_to_load = dedup_result.kept
        records_valid = len(records_to_load)
        logger.info(
            "Maritime ingestion: %d valid, %d to load after dedup, %d rejected",
            records_valid, len(records_to_load), rejected,
        )

        loaded = 0
        for rec in records_to_load:
            existing = (
                session.query(EmissionRecord)
                .filter_by(
                    source_record_id=rec.get("source_record_id"),
                    transport_mode=TRANSPORT_MODE,
                )
                .one_or_none()
            )
            metadata = rec.get("metadata") or {}
            metadata.update(
                {
                    "ingested_at": utc_now_iso(),
                    "pipeline_run_id": run_id,
                    "vessel_category": rec.get("vessel_category"),
                    "synthetic_imo_id": rec.get("synthetic_imo_id"),
                    "is_international": rec.get("is_international"),
                    "voyage_distance_km": rec.get("voyage_distance_km"),
                }
            )

            if existing is not None:
                existing.vehicle_category = rec.get("vehicle_category")
                existing.fuel_category = None
                existing.distance_km = rec.get("distance_km")
                existing.fuel_consumed_l = None
                existing.pollutant = rec.get("pollutant")
                existing.emission_value = rec.get("emission_value")
                existing.emission_unit = rec.get("emission_unit")
                existing.provenance_class = rec.get("provenance_class")
                existing.methodology_version = rec.get("methodology_version")
                existing.emission_factor_version = rec.get("emission_factor_version")
                existing.reporting_period = rec.get("reporting_period")
                existing.calculation_timestamp = datetime.fromisoformat(
                    rec.get("calculation_timestamp").replace("Z", "+00:00")
                ) if rec.get("calculation_timestamp") else datetime.utcnow()
                existing.source_dataset = rec.get("source_dataset")
                existing.quality_validation_status = rec.get(
                    "quality_validation_status", "pending"
                )
                existing.extra_metadata = metadata
                existing.notes = rec.get("notes")
            else:
                session.add(EmissionRecord(
                    source_record_id=rec.get("source_record_id"),
                    transport_mode=TRANSPORT_MODE,
                    vehicle_category=rec.get("vehicle_category"),
                    fuel_category=None,
                    distance_km=rec.get("distance_km"),
                    fuel_consumed_l=None,
                    pollutant=rec.get("pollutant"),
                    emission_value=rec.get("emission_value"),
                    emission_unit=rec.get("emission_unit"),
                    provenance_class=rec.get("provenance_class"),
                    methodology_version=rec.get("methodology_version"),
                    emission_factor_version=rec.get("emission_factor_version"),
                    reporting_period=rec.get("reporting_period"),
                    calculation_timestamp=datetime.fromisoformat(
                        rec.get("calculation_timestamp").replace("Z", "+00:00")
                    ) if rec.get("calculation_timestamp") else datetime.utcnow(),
                    source_dataset=rec.get("source_dataset"),
                    quality_validation_status=rec.get(
                        "quality_validation_status", "pending"
                    ),
                    extra_metadata=metadata,
                    notes=rec.get("notes"),
                ))
            loaded += 1

        session.commit()

        if pipeline_run is not None:
            pipeline_run.status = "completed"
            pipeline_run.records_valid = records_valid
            pipeline_run.records_loaded = loaded
            pipeline_run.records_rejected = rejected
            pipeline_run.completed_at = datetime.utcnow()
            session.commit()

        summary.update(
            {
                "status": "completed",
                "records_read": records_read,
                "records_valid": records_valid,
                "records_loaded": loaded,
                "records_rejected": rejected,
                "records_deduped_removed": dedup_result.removed_count,
                "methodology_version": METHODOLOGY_VERSION,
                "schema_version": SCHEMA_VERSION,
                "source_dataset": SOURCE_DATASET,
                "reporting_period": REPORTING_PERIOD,
            }
        )
        logger.info("Maritime ingestion completed: %s", summary)
        return summary

    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("Maritime ingestion pipeline failed")
        session.rollback()
        if pipeline_run is not None:
            pipeline_run.status = "failed"
            pipeline_run.error_message = str(exc)
            pipeline_run.completed_at = datetime.utcnow()
            session.commit()
        summary.update({"status": "failed", "error": str(exc)})
        raise
    finally:
        session.close()
        engine.dispose()


def main() -> None:
    """CLI entry point for the maritime ingestion pipeline."""
    import argparse

    parser = argparse.ArgumentParser(description="NTEIS maritime ingestion pipeline")
    parser.add_argument("--count", type=int, default=20, help="Number of synthetic records")
    parser.add_argument("--database-url", type=str, default=None, help="DATABASE_URL override")
    args = parser.parse_args()

    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
    run(count=args.count, database_url=args.database_url)


if __name__ == "__main__":
    main()
