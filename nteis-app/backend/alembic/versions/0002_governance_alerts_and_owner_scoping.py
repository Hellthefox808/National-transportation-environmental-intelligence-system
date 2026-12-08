"""Unify governance schema: owner scoping, factor versioning, anchors, pipelines, alerts.

Revision ID: 0002_governance_alerts
Revises: 0001_initial_schema
Create Date: 2026-12-08
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_governance_alerts"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    if is_pg:
        op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto"')
        op.execute('CREATE EXTENSION IF NOT EXISTS "postgis"')

    op.add_column(
        "emission_factors",
        sa.Column(
            "emission_factor_version",
            sa.String(length=20),
            nullable=True,
            server_default="v1.0-2026",
        ),
    )

    op.add_column(
        "emission_records",
        sa.Column("owner_user_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index(
        "ix_emission_records_owner_user_id",
        "emission_records",
        ["owner_user_id"],
    )
    op.add_column(
        "emission_records",
        sa.Column(
            "emission_factor_version",
            sa.String(length=20),
            nullable=True,
            server_default="v1.0-2026",
        ),
    )
    op.add_column(
        "emission_records",
        sa.Column("notes", sa.Text(), nullable=True),
    )

    op.create_table(
        "spatial_corridor_anchors",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("anchor_code", sa.String(length=64), nullable=False, unique=True),
        sa.Column("state_name", sa.String(length=120), nullable=False),
        sa.Column("region", sa.String(length=64), nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("intensity_kt", sa.Float(), nullable=True),
        sa.Column(
            "provenance_class",
            sa.String(length=20),
            nullable=False,
            server_default="ESTIMATED",
        ),
        sa.Column(
            "synthetic", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index(
        "ix_spatial_corridor_anchors_state",
        "spatial_corridor_anchors",
        ["state_name", "transport_mode"],
    )
    if is_pg:
        op.execute(
            "ALTER TABLE public.spatial_corridor_anchors "
            "ADD COLUMN IF NOT EXISTS location geography(Point, 4326)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_spatial_corridor_anchors_geom "
            "ON public.spatial_corridor_anchors USING GIST (location)"
        )

    op.create_table(
        "pipeline_runs",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("pipeline_name", sa.String(length=100), nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "records_read", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "records_valid", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "records_loaded", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column(
            "records_rejected", sa.Integer(), nullable=False, server_default="0"
        ),
        sa.Column("schema_version", sa.String(length=20), nullable=False),
        sa.Column("methodology_version", sa.String(length=20), nullable=False),
        sa.Column("emission_factor_version", sa.String(length=20), nullable=False),
        sa.Column("source_dataset", sa.String(length=100), nullable=False),
        sa.Column("reporting_period", sa.String(length=20), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("metadata", postgresql.JSONB(), nullable=True),
    )
    op.create_index(
        "ix_pipeline_runs_pipeline_name", "pipeline_runs", ["pipeline_name"]
    )
    op.create_index(
        "ix_pipeline_runs_mode_status",
        "pipeline_runs",
        ["transport_mode", "status"],
    )

    op.create_table(
        "alert_rules",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("rule_code", sa.String(length=64), nullable=False, unique=True),
        sa.Column("indicator_id", sa.String(length=64), nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=False),
        sa.Column("pollutant", sa.String(length=20), nullable=False),
        sa.Column("threshold_value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(length=32), nullable=False),
        sa.Column("averaging_period", sa.String(length=32), nullable=False),
        sa.Column("governing_reference", sa.Text(), nullable=False),
        sa.Column("geographic_scope", sa.String(length=120), nullable=False),
        sa.Column("rule_version", sa.String(length=20), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_alert_rules_indicator", "alert_rules", ["indicator_id"])
    op.create_index("ix_alert_rules_mode", "alert_rules", ["transport_mode"])

    op.create_table(
        "alert_events",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column(
            "rule_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("alert_rules.id"),
            nullable=True,
        ),
        sa.Column("rule_code", sa.String(length=64), nullable=False),
        sa.Column("transport_mode", sa.String(length=50), nullable=False),
        sa.Column("pollutant", sa.String(length=20), nullable=False),
        sa.Column("observed_value", sa.Float(), nullable=False),
        sa.Column("threshold_value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(length=32), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column(
            "provenance_class",
            sa.String(length=20),
            nullable=False,
            server_default="ESTIMATED",
        ),
        sa.Column(
            "synthetic", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("triggered_by", sa.String(length=100), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_alert_events_rule_code", "alert_events", ["rule_code"])
    op.create_index("ix_alert_events_mode", "alert_events", ["transport_mode"])


def downgrade() -> None:
    op.drop_index("ix_alert_events_mode", table_name="alert_events")
    op.drop_index("ix_alert_events_rule_code", table_name="alert_events")
    op.drop_table("alert_events")

    op.drop_index("ix_alert_rules_mode", table_name="alert_rules")
    op.drop_index("ix_alert_rules_indicator", table_name="alert_rules")
    op.drop_table("alert_rules")

    op.drop_index("ix_pipeline_runs_mode_status", table_name="pipeline_runs")
    op.drop_index("ix_pipeline_runs_pipeline_name", table_name="pipeline_runs")
    op.drop_table("pipeline_runs")

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_spatial_corridor_anchors_geom")
    op.drop_index(
        "ix_spatial_corridor_anchors_state", table_name="spatial_corridor_anchors"
    )
    op.drop_table("spatial_corridor_anchors")

    op.drop_column("emission_records", "notes")
    op.drop_column("emission_records", "emission_factor_version")
    op.drop_index("ix_emission_records_owner_user_id", table_name="emission_records")
    op.drop_column("emission_records", "owner_user_id")
    op.drop_column("emission_factors", "emission_factor_version")
