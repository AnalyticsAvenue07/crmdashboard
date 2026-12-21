"""Add assignee_raw_data to leads.

Revision ID: d5e6f7a8b9c0
Revises: c4d5e6f7a8b9
Create Date: 2026-09-15 18:30:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


# ---------------------------------------------------------------------------
# Alembic revision identifiers
# ---------------------------------------------------------------------------

revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, None] = "c4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    # -----------------------------------------------------------------------
    # 1. Add assignee_raw_data column
    # -----------------------------------------------------------------------

    if "assignee_raw_data" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "assignee_raw_data",
                JSONB(),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 2. Backfill existing leads
    #
    # The current application already stores the normalized assignee data in:
    #   - assignee
    #   - assignee_name
    #   - telecrm_assignee_id
    #
    # Build the JSON payload expected by the current Lead model/service.
    # -----------------------------------------------------------------------

    op.execute(
        """
        UPDATE leads
        SET assignee_raw_data =
            jsonb_build_object(
                'employeeid',
                assignee,
                'name',
                assignee_name
            )
        WHERE assignee_raw_data IS NULL
          AND (
              assignee IS NOT NULL
              OR assignee_name IS NOT NULL
              OR telecrm_assignee_id IS NOT NULL
          )
        """
    )


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "assignee_raw_data" in lead_columns:
        op.drop_column(
            "leads",
            "assignee_raw_data",
        )
