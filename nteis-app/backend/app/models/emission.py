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
    source = Column(Text, nullable=False)
    effective_from = Column(DateTime(timezone=True), nullable=False)
    effective_to = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)


class EmissionRecord(Base):
    """Individual emission calculation record with full provenance."""

    __tablename__ = "emission_records"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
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
    reporting_period = Column(String(20), nullable=False)
    calculation_timestamp = Column(
        DateTime(timezone=True), default=_utc_now, nullable=False
    )
    source_dataset = Column(String(100), nullable=False)
    source_record_id = Column(String(100), nullable=True)
    quality_validation_status = Column(String(20), default="pending", nullable=False)
    extra_metadata = Column("metadata", JSON().with_variant(JSONB, "postgresql"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)

    emission_factor = relationship("EmissionFactor")

    __table_args__ = (
        Index("ix_emission_records_mode_period", "transport_mode", "reporting_period"),
        Index("ix_emission_records_provenance", "provenance_class"),
    )


class AuditLog(Base):
    """Immutable audit trail for sensitive operations."""

    __tablename__ = "audit_logs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor_id = Column(String(100), nullable=True)
    action = Column(String(100), nullable=False)
    resource_type = Column(String(50), nullable=False)
    resource_id = Column(String(100), nullable=True)
    details = Column(JSON().with_variant(JSONB, "postgresql"), nullable=True)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utc_now, nullable=False)
