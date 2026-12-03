"""Initial NTEIS schema: emission_factors, emission_records, audit_logs.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-03
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "emission_factors",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=False),
        sa.Column("vehicle_category", sa.String(length=50), nullable=True),
        sa.Column("fuel_category", sa.String(length=50), nullable=False),
        sa.Column("pollutant", sa.String(length=20), nullable=False),
        sa.Column("value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(length=20), nullable=False),
        sa.Column("methodology_version", sa.String(length=20), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_emission_factors_transport_mode", "emission_factors", ["transport_mode"])
    op.create_index(
        "ix_emission_factors_vehicle_category",
        "emission_factors",
        ["vehicle_category"],
    )
    op.create_index("ix_emission_factors_fuel_category", "emission_factors", ["fuel_category"])
    op.create_index("ix_emission_factors_pollutant", "emission_factors", ["pollutant"])

    op.create_table(
        "emission_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=False),
        sa.Column("vehicle_category", sa.String(length=50), nullable=True),
        sa.Column("fuel_category", sa.String(length=50), nullable=True),
        sa.Column("distance_km", sa.Float(), nullable=True),
        sa.Column("fuel_consumed_l", sa.Float(), nullable=True),
        sa.Column("pollutant", sa.String(length=20), nullable=False),
        sa.Column("emission_value", sa.Float(), nullable=False),
        sa.Column("emission_unit", sa.String(length=20), nullable=False),
        sa.Column("provenance_class", sa.String(length=20), nullable=False),
        sa.Column("methodology_version", sa.String(length=20), nullable=False),
        sa.Column(
            "emission_factor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("emission_factors.id"),
            nullable=True,
        ),
        sa.Column("reporting_period", sa.String(length=20), nullable=False),
        sa.Column("calculation_timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_dataset", sa.String(length=100), nullable=False),
        sa.Column("source_record_id", sa.String(length=100), nullable=True),
        sa.Column("quality_validation_status", sa.String(length=20), nullable=False),
        sa.Column("metadata", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_emission_records_transport_mode", "emission_records", ["transport_mode"])
    op.create_index(
        "ix_emission_records_vehicle_category",
        "emission_records",
        ["vehicle_category"],
    )
    op.create_index("ix_emission_records_fuel_category", "emission_records", ["fuel_category"])
    op.create_index("ix_emission_records_pollutant", "emission_records", ["pollutant"])
    op.create_index(
        "ix_emission_records_mode_period",
        "emission_records",
        ["transport_mode", "reporting_period"],
    )
    op.create_index("ix_emission_records_provenance", "emission_records", ["provenance_class"])

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("actor_id", sa.String(length=100), nullable=True),
        sa.Column("action", sa.String(length=100), nullable=False),
        sa.Column("resource_type", sa.String(length=50), nullable=False),
        sa.Column("resource_id", sa.String(length=100), nullable=True),
        sa.Column("details", postgresql.JSONB(), nullable=True),
        sa.Column("ip_address", sa.String(length=45), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("audit_logs")
    op.drop_index("ix_emission_records_provenance", table_name="emission_records")
    op.drop_index("ix_emission_records_mode_period", table_name="emission_records")
    op.drop_index("ix_emission_records_pollutant", table_name="emission_records")
    op.drop_index("ix_emission_records_fuel_category", table_name="emission_records")
    op.drop_index("ix_emission_records_vehicle_category", table_name="emission_records")
    op.drop_index("ix_emission_records_transport_mode", table_name="emission_records")
    op.drop_table("emission_records")
    op.drop_index("ix_emission_factors_pollutant", table_name="emission_factors")
    op.drop_index("ix_emission_factors_fuel_category", table_name="emission_factors")
    op.drop_index("ix_emission_factors_vehicle_category", table_name="emission_factors")
    op.drop_index("ix_emission_factors_transport_mode", table_name="emission_factors")
    op.drop_table("emission_factors")
