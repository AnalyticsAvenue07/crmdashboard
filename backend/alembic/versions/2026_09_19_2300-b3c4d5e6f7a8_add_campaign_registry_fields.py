"""Add campaign registry metadata.

Revision ID: d8e4f6a1b2c3
Revises: 7c91e2ab4f6d
Create Date: 2026-09-19 23:00:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8e4f6a1b2c3"
down_revision: Union[str, None] = "7c91e2ab4f6d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    tables = set(inspector.get_table_names())

    if "campaigns" not in tables:
        raise RuntimeError("Table campaigns does not exist.")

    columns = {
        column["name"]: column
        for column in inspector.get_columns("campaigns")
    }

    # ------------------------------------------------------------------
    # 1. Add campaign registry fields
    # ------------------------------------------------------------------

    if "telecrm_campaign_id" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "telecrm_campaign_id",
                sa.String(),
                nullable=True,
            ),
        )

    if "source" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "source",
                sa.String(),
                nullable=True,
            ),
        )

    if "platform" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "platform",
                sa.String(),
                nullable=True,
            ),
        )

    if "first_seen_at" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "first_seen_at",
                sa.DateTime(timezone=True),
                nullable=True,
            ),
        )

    if "last_seen_at" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "last_seen_at",
                sa.DateTime(timezone=True),
                nullable=True,
            ),
        )

    if "raw_data" not in columns:
        op.add_column(
            "campaigns",
            sa.Column(
                "raw_data",
                sa.dialects.postgresql.JSONB(astext_type=sa.Text()),
                nullable=True,
            ),
        )

    # ------------------------------------------------------------------
    # 2. Backfill existing campaign metadata
    # ------------------------------------------------------------------

    conn.execute(
        sa.text(
            """
            UPDATE campaigns
            SET
                source = COALESCE(source, 'Facebook'),
                platform = COALESCE(platform, 'Facebook'),
                first_seen_at = COALESCE(first_seen_at, created_at),
                last_seen_at = COALESCE(last_seen_at, updated_at),
                raw_data = COALESCE(raw_data, '{}'::jsonb)
            """
        )
    )

    # ------------------------------------------------------------------
    # 3. Create unique index for real TeleCRM campaign IDs
    #
    # NULL values are allowed and do not conflict in PostgreSQL.
    # We intentionally do NOT fabricate TeleCRM IDs for legacy rows.
    # ------------------------------------------------------------------

    existing_indexes = {
        index["name"]
        for index in inspector.get_indexes("campaigns")
    }

    if "ix_campaigns_telecrm_campaign_id" not in existing_indexes:
        op.create_index(
            "ix_campaigns_telecrm_campaign_id",
            "campaigns",
            ["telecrm_campaign_id"],
            unique=True,
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    existing_indexes = {
        index["name"]
        for index in inspector.get_indexes("campaigns")
    }

    if "ix_campaigns_telecrm_campaign_id" in existing_indexes:
        op.drop_index(
            "ix_campaigns_telecrm_campaign_id",
            table_name="campaigns",
        )

    columns = {
        column["name"]
        for column in inspector.get_columns("campaigns")
    }

    if "raw_data" in columns:
        op.drop_column("campaigns", "raw_data")

    if "last_seen_at" in columns:
        op.drop_column("campaigns", "last_seen_at")

    if "first_seen_at" in columns:
        op.drop_column("campaigns", "first_seen_at")

    if "platform" in columns:
        op.drop_column("campaigns", "platform")

    if "source" in columns:
        op.drop_column("campaigns", "source")

    if "telecrm_campaign_id" in columns:
        op.drop_column("campaigns", "telecrm_campaign_id")