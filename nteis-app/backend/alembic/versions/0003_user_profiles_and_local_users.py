"""Add user_profiles and local_auth_users tables for Supabase/local auth sync.

Revision ID: 0003_user_profiles
Revises: 0002_governance_alerts
Create Date: 2026-12-08
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0003_user_profiles"
down_revision = "0002_governance_alerts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_profiles",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("email", sa.String(length=255), nullable=False, unique=True),
        sa.Column("username", sa.String(length=100), nullable=True, unique=True),
        sa.Column("full_name", sa.String(length=150), nullable=True),
        sa.Column(
            "role", sa.String(length=32), nullable=False, server_default="viewer"
        ),
        sa.Column(
            "auth_provider",
            sa.String(length=32),
            nullable=False,
            server_default="supabase",
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_user_profiles_email", "user_profiles", ["email"])

    op.create_table(
        "local_auth_users",
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False
        ),
        sa.Column("username", sa.String(length=100), nullable=False, unique=True),
        sa.Column("email", sa.String(length=255), nullable=False, unique=True),
        sa.Column("full_name", sa.String(length=150), nullable=True),
        sa.Column("hashed_password", sa.Text(), nullable=False),
        sa.Column(
            "role", sa.String(length=32), nullable=False, server_default="viewer"
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_local_auth_users_username", "local_auth_users", ["username"])
    op.create_index("ix_local_auth_users_email", "local_auth_users", ["email"])


def downgrade() -> None:
    op.drop_index("ix_local_auth_users_email", table_name="local_auth_users")
    op.drop_index("ix_local_auth_users_username", table_name="local_auth_users")
    op.drop_table("local_auth_users")

    op.drop_index("ix_user_profiles_email", table_name="user_profiles")
    op.drop_table("user_profiles")
