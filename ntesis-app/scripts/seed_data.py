"""NTEIS data seed script.

Loads versioned emission factors (from data/emission-factors/*.csv) and
synthetic road / aviation / maritime emission records into PostgreSQL
idempotently. Every record carries full provenance: source dataset, source
record, methodology version, emission factor version, reporting period,
provenance class, unit, calculation timestamp, and quality validation status.

Synthetic data only — no live government database access.

Usage:
    python scripts/seed_data.py [--factors-only] [--records-only]
                                [--road-count 50] [--aviation-count 20]
                                [--maritime-count 20] [--database-url ...]
"""

from __future__ import annotations

import argparse
import csv
import logging
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

# Ensure the repo root (ntesis-app) is importable so pipelines._db resolves.
_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from pipelines._base import get_logger, METHODOLOGY_VERSION, SOURCE_DATASET  # noqa: E402
from pipelines._db import (  # noqa: E402
    make_session,
    EmissionFactor,
    EmissionRecord,
    PipelineRun,
    SOURCE_DATASET as DB_SOURCE_DATASET,
    METHODOLOGY_VERSION as DB_METHODOLOGY_VERSION,
)
from pipelines.ingestion.road_ingestion import load_source_records as load_road  # noqa: E402
from pipelines.ingestion.aviation_ingestion import (  # noqa: E402
    load_source_records as load_aviation,
)
from pipelines.ingestion.maritime_ingestion import (  # noqa: E402
    load_source_records as load_maritime,
)

logger = get_logger("nteis.seed")

REPO_ROOT = Path(__file__).resolve().parents[1]
FACTORS_DIR = REPO_ROOT / "data" / "emission-factors"
REPORTING_PERIOD = "2026-12"

FACTOR_FILES = {
    "road": FACTORS_DIR / "road-factors.csv",
    "aviation": FACTORS_DIR / "aviation-factors.csv",
    "maritime": FACTORS_DIR / "maritime-factors.csv",
}


def _parse_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("true", "1", "yes", "y")


def _parse_datetime(value: str) -> datetime:
    value = value.strip()
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    return datetime.fromisoformat(value)


def load_emission_factors(session, database_url: Optional[str] = None) -> int:
    """Upsert emission factors from CSV files. Idempotent by natural key."""
    loaded = 0
    for transport_mode, file_path in FACTOR_FILES.items():
        if not file_path.exists():
            logger.warning("Emission factor file not found: %s", file_path)
            continue
        logger.info("Loading emission factors from %s", file_path)
        with file_path.open("r", encoding="utf-8", newline="") as fh:
            reader = csv.DictReader(fh)
            for row in reader:
                natural = dict(
                    transport_mode=row.get("transport_mode", transport_mode),
                    vehicle_category=row.get("vehicle_category") or None,
                    fuel_category=row.get("fuel_category"),
                    pollutant=row.get("pollutant"),
                    methodology_version=row.get("methodology_version", METHODOLOGY_VERSION),
                )
                existing = (
                    session.query(EmissionFactor)
                    .filter_by(**natural)
                    .one_or_none()
                )
                effective_to = row.get("effective_to") or None
                payload = dict(
                    value=float(row.get("value") or 0),
                    unit=row.get("unit", "g/km"),
                    source=row.get("source", "synthetic_prototype_registry"),
                    effective_from=_parse_datetime(
                        row.get("effective_from", "2026-01-01T00:00:00Z")
                    ),
                    effective_to=_parse_datetime(effective_to) if effective_to else None,
                    is_active=_parse_bool(row.get("is_active", "true")),
                    emission_factor_version=row.get(
                        "emission_factor_version", METHODOLOGY_VERSION
                    ),
                )
                if existing is not None:
                    for k, v in payload.items():
                        setattr(existing, k, v)
                else:
                    session.add(EmissionFactor(**natural, **payload))
                loaded += 1
        session.commit()
    logger.info("Emission factors loaded/upserted: %d", loaded)
    return loaded


def load_synthetic_records(
    session,
    road_count: int = 50,
    aviation_count: int = 20,
    maritime_count: int = 20,
    database_url: Optional[str] = None,
) -> Dict[str, int]:
    """Generate and upsert synthetic emission records per transport mode."""
    counts: Dict[str, int] = {}

    for mode, loader, count in (
        ("road", load_road, road_count),
        ("aviation", load_aviation, aviation_count),
        ("maritime", load_maritime, maritime_count),
    ):
        logger.info("Loading %s synthetic records (count=%d)", mode, count)
        raw_records = loader(count=count)
        loaded = 0
        rejected = 0
        for rec in raw_records:
            try:
                existing = (
                    session.query(EmissionRecord)
                    .filter_by(
                        source_record_id=rec.get("source_record_id"),
                        transport_mode=rec.get("transport_mode", mode),
                    )
                    .one_or_none()
                )
                metadata = rec.get("metadata") or {}
                metadata["seeded_at"] = datetime.utcnow().isoformat()
                metadata["source_dataset"] = SOURCE_DATASET

                if existing is not None:
                    existing.vehicle_category = rec.get("vehicle_category")
                    existing.fuel_category = rec.get("fuel_category")
                    existing.distance_km = rec.get("distance_km")
                    existing.fuel_consumed_l = rec.get("fuel_consumed_l")
                    existing.pollutant = rec.get("pollutant")
                    existing.emission_value = rec.get("emission_value")
                    existing.emission_unit = rec.get("emission_unit")
                    existing.provenance_class = rec.get("provenance_class")
                    existing.methodology_version = rec.get("methodology_version")
                    existing.emission_factor_version = rec.get(
                        "emission_factor_version", METHODOLOGY_VERSION
                    )
                    existing.reporting_period = rec.get("reporting_period", REPORTING_PERIOD)
                    ts = rec.get("calculation_timestamp")
                    existing.calculation_timestamp = (
                        datetime.fromisoformat(ts.replace("Z", "+00:00"))
                        if ts
                        else datetime.utcnow()
                    )
                    existing.source_dataset = rec.get("source_dataset", SOURCE_DATASET)
                    existing.quality_validation_status = rec.get(
                        "quality_validation_status", "pending"
                    )
                    existing.extra_metadata = metadata
                    existing.notes = rec.get("notes")
                else:
                    session.add(EmissionRecord(
                        source_record_id=rec.get("source_record_id"),
                        transport_mode=rec.get("transport_mode", mode),
                        vehicle_category=rec.get("vehicle_category"),
                        fuel_category=rec.get("fuel_category"),
                        distance_km=rec.get("distance_km"),
                        fuel_consumed_l=rec.get("fuel_consumed_l"),
                        pollutant=rec.get("pollutant"),
                        emission_value=rec.get("emission_value"),
                        emission_unit=rec.get("emission_unit"),
                        provenance_class=rec.get("provenance_class"),
                        methodology_version=rec.get("methodology_version"),
                        emission_factor_version=rec.get(
                            "emission_factor_version", METHODOLOGY_VERSION
                        ),
                        reporting_period=rec.get("reporting_period", REPORTING_PERIOD),
                        calculation_timestamp=(
                            datetime.fromisoformat(ts.replace("Z", "+00:00"))
                            if (ts := rec.get("calculation_timestamp"))
                            else datetime.utcnow()
                        ),
                        source_dataset=rec.get("source_dataset", SOURCE_DATASET),
                        quality_validation_status=rec.get(
                            "quality_validation_status", "pending"
                        ),
                        extra_metadata=metadata,
                        notes=rec.get("notes"),
                    ))
                loaded += 1
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning("Failed to seed record %s: %s", rec.get("source_record_id"), exc)
                rejected += 1
        session.commit()
        counts[mode] = {"read": len(raw_records), "loaded": loaded, "rejected": rejected}
        logger.info("%s: read=%d loaded=%d rejected=%d", mode, len(raw_records), loaded, rejected)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="NTEIS data seed script")
    parser.add_argument("--factors-only", action="store_true", help="Load emission factors only")
    parser.add_argument("--records-only", action="store_true", help="Load synthetic records only")
    parser.add_argument("--road-count", type=int, default=50)
    parser.add_argument("--aviation-count", type=int, default=20)
    parser.add_argument("--maritime-count", type=int, default=20)
    parser.add_argument("--database-url", type=str, default=None, help="DATABASE_URL override")
    args = parser.parse_args()

    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
    database_url = args.database_url or os.getenv("DATABASE_URL")

    session, engine = make_session(database_url)
    run_id = None
    try:
        run_id = __import__("uuid").uuid4()
        pipeline_run = PipelineRun(
            id=run_id,
            pipeline_name="seed_data",
            transport_mode=None,
            status="started",
            records_read=0,
            schema_version="1.0.0",
            methodology_version=METHODOLOGY_VERSION,
            emission_factor_version=METHODOLOGY_VERSION,
            source_dataset=SOURCE_DATASET,
            reporting_period=REPORTING_PERIOD,
        )
        session.add(pipeline_run)
        session.commit()

        factors_loaded = 0
        record_counts: Dict[str, int] = {}

        if args.records_only:
            record_counts = load_synthetic_records(
                session,
                road_count=args.road_count,
                aviation_count=args.aviation_count,
                maritime_count=args.maritime_count,
                database_url=database_url,
            )
        elif args.factors_only:
            factors_loaded = load_emission_factors(session, database_url=database_url)
        else:
            factors_loaded = load_emission_factors(session, database_url=database_url)
            record_counts = load_synthetic_records(
                session,
                road_count=args.road_count,
                aviation_count=args.aviation_count,
                maritime_count=args.maritime_count,
                database_url=database_url,
            )

        pipeline_run.status = "completed"
        pipeline_run.records_loaded = sum(v["loaded"] for v in record_counts.values())
        pipeline_run.records_read = sum(v["read"] for v in record_counts.values())
        pipeline_run.completed_at = datetime.utcnow()
        pipeline_run.extra_metadata = {
            "factors_loaded": factors_loaded,
            "record_counts": record_counts,
        }
        session.commit()

        logger.info(
            "Seed complete: factors=%d, records=%s",
            factors_loaded,
            record_counts,
        )
    except Exception:  # pragma: no cover - defensive
        logger.exception("Seed script failed")
        session.rollback()
        if run_id is not None:
            pr = session.query(PipelineRun).get(run_id)
            if pr is not None:
                pr.status = "failed"
                pr.completed_at = datetime.utcnow()
                session.commit()
        raise
    finally:
        session.close()
        engine.dispose()


if __name__ == "__main__":
    main()
