"""SQLAlchemy database models for NTEIS."""

from datetime import datetime, timezone
import uuid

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
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.db.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ProvenanceClass(str):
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
    emission_factor_version = Column(
        String(20), nullable=True, default="v1.0-2026"
    )
    source = Column(Text, nullable=False)
    effective_from = Column(DateTime(timezone=True), nullable=False)
    effective_to = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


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
        Uuid(as_uuid=True),
        ForeignKey("emission_factors.id"),
        nullable=True,
    )
    emission_factor_version = Column(
        String(20), nullable=True, default="v1.0-2026"
    )
    reporting_period = Column(String(20), nullable=False)
    calculation_timestamp = Column(
        DateTime(timezone=True), default=_utc_now, nullable=False
    )
    source_dataset = Column(String(100), nullable=False)
    source_record_id = Column(String(100), nullable=True)
    quality_validation_status = Column(
        String(20), default="pending", nullable=False
    )
    extra_metadata = Column(
        "metadata", JSON().with_variant(JSONB, "postgresql"), nullable=True
    )
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    emission_factor = relationship("EmissionFactor")

    __table_args__ = (
        Index(
            "ix_emission_records_mode_period",
            "transport_mode",
            "reporting_period",
        ),
        Index("ix_emission_records_provenance", "provenance_class"),
    )


class SpatialCorridorAnchor(Base):
    """Geospatial multimodal corridor anchor node (WGS84 / PostGIS-compatible)."""

    __tablename__ = "spatial_corridor_anchors"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    anchor_code = Column(String(64), nullable=False, unique=True)
    state_name = Column(String(120), nullable=False)
    region = Column(String(64), nullable=False)
    transport_mode = Column(String(50), nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    intensity_kt = Column(Float, nullable=True)
    provenance_class = Column(String(20), default="ESTIMATED", nullable=False)
    synthetic = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


class PipelineRun(Base):
    """Immutable lineage log for ingestion and seed executions."""

    __tablename__ = "pipeline_runs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pipeline_name = Column(String(100), nullable=False, index=True)
    transport_mode = Column(String(50), nullable=True, index=True)
    status = Column(String(20), nullable=False)
    records_read = Column(Integer, default=0, nullable=False)
    records_valid = Column(Integer, default=0, nullable=False)
    records_loaded = Column(Integer, default=0, nullable=False)
    records_rejected = Column(Integer, default=0, nullable=False)
    schema_version = Column(String(20), nullable=False)
    methodology_version = Column(String(20), nullable=False)
    emission_factor_version = Column(String(20), nullable=False)
    source_dataset = Column(String(100), nullable=False)
    reporting_period = Column(String(20), nullable=False)
    started_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)
    extra_metadata = Column(
        "metadata", JSON().with_variant(JSONB, "postgresql"), nullable=True
    )


class AlertRule(Base):
    """Prototype threshold alert rule with documented governing reference."""

    __tablename__ = "alert_rules"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rule_code = Column(String(64), nullable=False, unique=True)
    indicator_id = Column(String(64), nullable=False, index=True)
    transport_mode = Column(String(50), nullable=False, index=True)
    pollutant = Column(String(20), nullable=False)
    threshold_value = Column(Float, nullable=False)
    unit = Column(String(32), nullable=False)
    averaging_period = Column(String(32), nullable=False)
    governing_reference = Column(Text, nullable=False)
    geographic_scope = Column(String(120), nullable=False)
    rule_version = Column(String(20), nullable=False)
    severity = Column(String(20), nullable=False)
    explanation = Column(Text, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


class AlertEvent(Base):
    """Informational prototype threshold evaluation event (never regulatory enforcement)."""

    __tablename__ = "alert_events"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rule_id = Column(
        Uuid(as_uuid=True), ForeignKey("alert_rules.id"), nullable=True
    )
    rule_code = Column(String(64), nullable=False, index=True)
    transport_mode = Column(String(50), nullable=False, index=True)
    pollutant = Column(String(20), nullable=False)
    observed_value = Column(Float, nullable=False)
    threshold_value = Column(Float, nullable=False)
    unit = Column(String(32), nullable=False)
    severity = Column(String(20), nullable=False)
    provenance_class = Column(String(20), default="ESTIMATED", nullable=False)
    synthetic = Column(Boolean, default=True, nullable=False)
    message = Column(Text, nullable=False)
    triggered_by = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


class AuditLog(Base):
    """Immutable audit trail for sensitive operations."""

    __tablename__ = "audit_logs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_user_id = Column(Uuid(as_uuid=True), nullable=True, index=True)
    actor_id = Column(String(100), nullable=True)
    action = Column(String(100), nullable=False)
    resource_type = Column(String(50), nullable=False)
    resource_id = Column(String(100), nullable=True)
    details = Column(JSON().with_variant(JSONB, "postgresql"), nullable=True)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


class UserProfile(Base):
    """Synchronized user profile mirroring Supabase Auth / local accounts."""

    __tablename__ = "user_profiles"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, unique=True, index=True)
    username = Column(String(100), nullable=True, unique=True)
    full_name = Column(String(150), nullable=True)
    role = Column(String(32), default="viewer", nullable=False)
    auth_provider = Column(String(32), default="supabase", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )


class LocalAuthUser(Base):
    """Prototype/offline database-backed credentials (service_role / backend only)."""

    __tablename__ = "local_auth_users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String(100), nullable=False, unique=True, index=True)
    email = Column(String(255), nullable=False, unique=True, index=True)
    full_name = Column(String(150), nullable=True)
    hashed_password = Column(Text, nullable=False)
    role = Column(String(32), default="viewer", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )
