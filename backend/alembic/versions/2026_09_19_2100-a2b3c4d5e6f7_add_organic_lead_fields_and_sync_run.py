"""Add organic lead fields and organic sync run tracking.

This migration:
1. Allows leads.campaign_id to be NULL for organic leads.
2. Adds organic_lead flag.
3. Adds organic_lead_raw JSONB payload storage.
4. Adds organic_synced_at timestamp.
5. Adds filtered indexes for organic lead analytics.
6. Creates organic_sync_runs table.

Revision ID: a2b3c4d5e6f7
Revises: f7a8b9c0d1e2
Create Date: 2026-09-19 21:00:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


# ---------------------------------------------------------------------------
# Alembic revision identifiers
# ---------------------------------------------------------------------------

revision: str = "a2b3c4d5e6f7"
down_revision: Union[str, None] = "f7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # -----------------------------------------------------------------------
    # 1. Allow campaign_id to be NULL
    #
    # Organic leads are intentionally not associated with the campaign.
    # Existing campaign leads remain unchanged.
    # -----------------------------------------------------------------------

    lead_columns = {
        column["name"]: column
        for column in inspector.get_columns("leads")
    }

    if "campaign_id" not in lead_columns:
        raise RuntimeError(
            "Expected leads.campaign_id column was not found."
        )

    if lead_columns["campaign_id"]["nullable"] is False:
        op.alter_column(
            "leads",
            "campaign_id",
            existing_type=sa.Integer(),
            nullable=True,
        )

    # -----------------------------------------------------------------------
    # 2. Add organic_lead flag
    #
    # Existing records are normal campaign records, therefore they default
    # to FALSE.
    # -----------------------------------------------------------------------

    if "organic_lead" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "organic_lead",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("FALSE"),
            ),
        )

    # -----------------------------------------------------------------------
    # 3. Add raw organic lead payload
    # -----------------------------------------------------------------------

    # Refresh schema information after adding the previous column.
    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "organic_lead_raw" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "organic_lead_raw",
                JSONB(),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 4. Add organic sync timestamp
    # -----------------------------------------------------------------------

    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "organic_synced_at" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "organic_synced_at",
                sa.DateTime(timezone=True),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 5. Organic lead indexes
    #
    # Partial indexes are used so the indexes only contain organic leads.
    # This keeps the indexes smaller and optimized for the organic dashboard.
    # -----------------------------------------------------------------------

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_organic_origin
        ON leads (data_origin)
        WHERE organic_lead = TRUE
        """
    )

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_organic_status
        ON leads (current_status)
        WHERE organic_lead = TRUE
        """
    )

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_organic_created
        ON leads (created_on)
        WHERE organic_lead = TRUE
        """
    )

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_organic_lead
        ON leads (telecrm_lead_id)
        WHERE organic_lead = TRUE
        """
    )

    # -----------------------------------------------------------------------
    # 6. Create organic_sync_runs table
    # -----------------------------------------------------------------------

    inspector = sa.inspect(conn)
    tables = set(inspector.get_table_names())

    if "organic_sync_runs" not in tables:
        op.create_table(
            "organic_sync_runs",

            sa.Column(
                "id",
                sa.Integer(),
                primary_key=True,
                autoincrement=True,
                nullable=False,
            ),

            sa.Column(
                "started_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),

            sa.Column(
                "completed_at",
                sa.DateTime(timezone=True),
                nullable=True,
            ),

            sa.Column(
                "status",
                sa.String(),
                nullable=False,
                server_default=sa.text("'RUNNING'"),
            ),

            sa.Column(
                "records_fetched",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "unique_records",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "records_inserted",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "records_updated",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "records_missing",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "duplicate_records",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "sync_duration_seconds",
                sa.Float(),
                nullable=True,
            ),

            sa.Column(
                "telecrm_total_count",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "last_successful_sync",
                sa.DateTime(timezone=True),
                nullable=True,
            ),

            sa.Column(
                "error_count",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),

            sa.Column(
                "error_message",
                sa.Text(),
                nullable=True,
            ),

            sa.Column(
                "sync_status_detail",
                sa.String(),
                nullable=True,
            ),

            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
        )

    # -----------------------------------------------------------------------
    # 7. Organic sync run index
    # -----------------------------------------------------------------------

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_organic_sync_runs_id
        ON organic_sync_runs (id)
        """
    )

    # -----------------------------------------------------------------------
    # 8. Optional useful index for sync history ordering
    # -----------------------------------------------------------------------

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_organic_sync_runs_started_at
        ON organic_sync_runs (started_at DESC)
        """
    )


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # -----------------------------------------------------------------------
    # 1. Remove organic sync indexes
    # -----------------------------------------------------------------------

    op.execute(
        "DROP INDEX IF EXISTS ix_organic_sync_runs_started_at"
    )

    op.execute(
        "DROP INDEX IF EXISTS ix_organic_sync_runs_id"
    )

    # -----------------------------------------------------------------------
    # 2. Drop organic_sync_runs table
    # -----------------------------------------------------------------------

    inspector = sa.inspect(conn)

    if "organic_sync_runs" in inspector.get_table_names():
        op.drop_table("organic_sync_runs")

    # -----------------------------------------------------------------------
    # 3. Remove organic lead indexes
    # -----------------------------------------------------------------------

    op.execute(
        "DROP INDEX IF EXISTS ix_leads_organic_origin"
    )

    op.execute(
        "DROP INDEX IF EXISTS ix_leads_organic_status"
    )

    op.execute(
        "DROP INDEX IF EXISTS ix_leads_organic_created"
    )

    op.execute(
        "DROP INDEX IF EXISTS ix_leads_organic_lead"
    )

    # -----------------------------------------------------------------------
    # 4. Remove organic lead columns
    # -----------------------------------------------------------------------

    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "organic_synced_at" in lead_columns:
        op.drop_column(
            "leads",
            "organic_synced_at",
        )

    if "organic_lead_raw" in lead_columns:
        op.drop_column(
            "leads",
            "organic_lead_raw",
        )

    if "organic_lead" in lead_columns:
        op.drop_column(
            "leads",
            "organic_lead",
        )

    # -----------------------------------------------------------------------
    # 5. Restore campaign_id NOT NULL
    #
    # We deliberately refuse to do this if organic leads exist with
    # campaign_id = NULL, because silently deleting or changing their
    # relationship would be destructive.
    # -----------------------------------------------------------------------

    null_campaign_count = conn.execute(
        sa.text(
            """
            SELECT COUNT(*)
            FROM leads
            WHERE campaign_id IS NULL
            """
        )
    ).scalar()

    if null_campaign_count and int(null_campaign_count) > 0:
        raise RuntimeError(
            "Cannot downgrade organic lead migration: "
            f"{null_campaign_count} leads have campaign_id = NULL. "
            "Restore a valid campaign_id before downgrading."
        )

    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]: column
        for column in inspector.get_columns("leads")
    }

    if "campaign_id" in lead_columns:
        op.alter_column(
            "leads",
            "campaign_id",
            existing_type=sa.Integer(),
            nullable=False,
        )