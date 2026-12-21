"""Drop daily lead snapshot table.

The application has been changed to no longer persist the
daily_lead_snapshot table.

Revision ID: f7a8b9c0d1e2
Revises: e6f7a8b9c0d1
Create Date: 2026-09-19 15:30:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# ---------------------------------------------------------------------------
# Alembic revision identifiers
# ---------------------------------------------------------------------------

revision: str = "f7a8b9c0d1e2"
down_revision: Union[str, None] = "e6f7a8b9c0d1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    """
    Drop daily_lead_snapshot if it exists.

    PostgreSQL automatically removes indexes belonging to a table when the
    table is dropped, so explicit index deletion is not required.

    We intentionally do NOT use CASCADE here. If another database object
    still depends on daily_lead_snapshot, PostgreSQL will stop the migration
    instead of silently deleting additional objects.
    """
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    tables = set(inspector.get_table_names())

    if "daily_lead_snapshot" in tables:
        op.drop_table("daily_lead_snapshot")


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    """
    Recreate the daily_lead_snapshot table using the original documented
    schema.
    """

    conn = op.get_bind()
    inspector = sa.inspect(conn)

    tables = set(inspector.get_table_names())

    if "daily_lead_snapshot" in tables:
        return

    # -----------------------------------------------------------------------
    # Recreate table
    # -----------------------------------------------------------------------

    op.create_table(
        "daily_lead_snapshot",

        sa.Column(
            "id",
            sa.Integer(),
            primary_key=True,
            autoincrement=True,
            nullable=False,
        ),

        sa.Column(
            "lead_id",
            sa.Integer(),
            sa.ForeignKey(
                "leads.id",
                ondelete="CASCADE",
            ),
            nullable=False,
        ),

        sa.Column(
            "campaign_id",
            sa.Integer(),
            sa.ForeignKey(
                "campaigns.id",
                ondelete="CASCADE",
            ),
            nullable=False,
        ),

        sa.Column(
            "snapshot_date",
            sa.Date(),
            nullable=False,
        ),

        sa.Column(
            "effective_status",
            sa.String(),
            nullable=False,
        ),

        sa.Column(
            "status_source_timestamp",
            sa.DateTime(timezone=True),
            nullable=True,
        ),

        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),

        sa.UniqueConstraint(
            "lead_id",
            "snapshot_date",
            name="uq_daily_lead_snapshot_lead_date",
        ),
    )

    # -----------------------------------------------------------------------
    # Indexes
    # -----------------------------------------------------------------------

    op.create_index(
        "ix_daily_lead_snapshot_id",
        "daily_lead_snapshot",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_daily_lead_snapshot_lead_id",
        "daily_lead_snapshot",
        ["lead_id"],
        unique=False,
    )

    op.create_index(
        "ix_daily_lead_snapshot_campaign_id",
        "daily_lead_snapshot",
        ["campaign_id"],
        unique=False,
    )

    op.create_index(
        "ix_daily_lead_snapshot_snapshot_date",
        "daily_lead_snapshot",
        ["snapshot_date"],
        unique=False,
    )

    op.create_index(
        "ix_daily_lead_snapshot_effective_status",
        "daily_lead_snapshot",
        ["effective_status"],
        unique=False,
    )

    op.create_index(
        "ix_snapshot_campaign_date_status",
        "daily_lead_snapshot",
        [
            "campaign_id",
            "snapshot_date",
            "effective_status",
        ],
        unique=False,
    )
