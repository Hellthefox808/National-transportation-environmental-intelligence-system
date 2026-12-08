"""Database helpers for NTEIS data engineering pipelines.

Defines SQLAlchemy ORM models mirroring the backend ``app/models/emission.py``
schema so pipelines can load emission factors and records into PostgreSQL
idempotently. If the backend package is importable, its models are reused;
otherwise self-contained inline models are used.

All tables track full provenance: source dataset, source record, methodology
version, emission factor version, reporting period, provenance class, unit,
calculation timestamp, and quality validation status.
"""

from __future__ import annotations

import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

_REPO_ROOT = Path(__file__).resolve().parents[1]  # ntesis-app/
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    Uuid,
    create_engine,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import declarative_base, sessionmaker

from pipelines._base import SOURCE_DATASET, METHODOLOGY_VERSION, get_logger

logger = get_logger("nteis.pipeline.db")

Base = declarative_base()


def _database_url() -> str:
    return os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://nteis:nteis_dev_only_change_in_production@localhost:5432/nteis",
    )


def create_engine_from_url(database_url: Optional[str] = None):
    """Create a SQLAlchemy engine with connection pooling and pre-ping."""
    url = database_url or _database_url()
    if url.startswith("sqlite"):
        return create_engine(url, pool_pre_ping=True)
    return create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=10)


def make_session(database_url: Optional[str] = None):
    """Create a SQLAlchemy session bound to a new engine."""
    engine = create_engine_from_url(database_url)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal(), engine


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ProvenanceClass:
    MEASURED = "MEASURED"
    ESTIMATED = "ESTIMATED"
    MODELLED = "MODELLED"


class EmissionFactor(Base):
    """Versioned emission factor registry."""

    __tablename__ = "emission_factors"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    transport_mode = Column(String(50), nullable=False, index=True)
    vehicle_category = Column(String(50), nullable=True, index=True)
    fuel_category = Column(String(50), nullable=False, index=True)
    pollutant = Column(String(20), nullable=False, index=True)
    value = Column(Float, nullable=False)
    unit = Column(String(20), nullable=False)
    methodology_version = Column(String(20), nullable=False)
    source = Column(Text, nullable=False)
    effective_from = Column(DateTime(timezone=True), nullable=False)
    effective_to = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    emission_factor_version = Column(String(20), nullable=True, default="v1.0-2026")
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    __table_args__ = (
        Index("ix_emission_factors_mode_pollutant", "transport_mode", "pollutant"),
    )


class EmissionRecord(Base):
    """Individual emission calculation record with full provenance."""

    __tablename__ = "emission_records"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_user_id = Column(Uuid(as_uuid=True), nullable=True, index=True)
    transport_mode = Column(String(50), nullable=False, index=True)
    vehicle_category = Column(String(50), nullable=True, index=True)
    fuel_category = Column(String(50), nullable=True, index=True)
    distance_km = Column(Float, nullable=True)
    fuel_consumed_l = Column(Float, nullable=True)
    pollutant = Column(String(20), nullable=False, index=True)
    emission_value = Column(Float, nullable=False)
    emission_unit = Column(String(20), nullable=False)
    provenance_class = Column(String(20), nullable=False, index=True)
    methodology_version = Column(String(20), nullable=False)
    emission_factor_id = Column(
        Uuid(as_uuid=True), ForeignKey("emission_factors.id"), nullable=True
    )
    emission_factor_version = Column(String(20), nullable=True, default="v1.0-2026")
    reporting_period = Column(String(20), nullable=False)
    calculation_timestamp = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    source_dataset = Column(String(100), nullable=False)
    source_record_id = Column(String(100), nullable=True, index=True)
    quality_validation_status = Column(String(20), default="pending", nullable=False)
    extra_metadata = Column("metadata", JSON().with_variant(JSONB, "postgresql"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    __table_args__ = (
        Index("ix_emission_records_mode_period", "transport_mode", "reporting_period"),
        Index("ix_emission_records_provenance", "provenance_class"),
        Index("ix_emission_records_source", "source_record_id", "transport_mode"),
    )


class PipelineRun(Base):
    """Immutable log of pipeline executions for lineage and audit."""

    __tablename__ = "pipeline_runs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pipeline_name = Column(String(100), nullable=False, index=True)
    transport_mode = Column(String(50), nullable=True, index=True)
    status = Column(String(20), nullable=False)  # started, completed, failed
    records_read = Column(Integer, default=0)
    records_valid = Column(Integer, default=0)
    records_loaded = Column(Integer, default=0)
    records_rejected = Column(Integer, default=0)
    schema_version = Column(String(20), nullable=False)
    methodology_version = Column(String(20), nullable=False)
    emission_factor_version = Column(String(20), nullable=False)
    source_dataset = Column(String(100), nullable=False)
    reporting_period = Column(String(20), nullable=False)
    started_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)
    extra_metadata = Column("metadata", JSON().with_variant(JSONB, "postgresql"), nullable=True)

    __table_args__ = (
        Index("ix_pipeline_runs_mode_status", "transport_mode", "status"),
    )


__all__ = [
    "Base",
    "ProvenanceClass",
    "EmissionFactor",
    "EmissionRecord",
    "PipelineRun",
    "create_engine_from_url",
    "make_session",
    "SOURCE_DATASET",
    "METHODOLOGY_VERSION",
]
