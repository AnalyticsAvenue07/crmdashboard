"""Enforce that organic leads are not attached to campaigns.

Revision ID: 7c91e2ab4f6d
Revises: 9f2a7c1d4e6b
Create Date: 2026-09-19 22:30:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "7c91e2ab4f6d"
down_revision: Union[str, None] = "9f2a7c1d4e6b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


CONSTRAINT_NAME = "ck_leads_organic_without_campaign"


def upgrade() -> None:
    conn = op.get_bind()

    # Repair existing dual-scope rows before enforcing the invariant.
    conn.execute(
        sa.text(
            """
            UPDATE leads
            SET campaign_id = NULL
            WHERE organic_lead = TRUE
              AND campaign_id IS NOT NULL
            """
        )
    )

    # Prevent organic leads from ever being attached to a campaign (idempotent).
    inspector = sa.inspect(conn)
    existing_checks = {
        c["name"] for c in inspector.get_check_constraints("leads")
    }
    if CONSTRAINT_NAME not in existing_checks:
        op.create_check_constraint(
            CONSTRAINT_NAME,
            "leads",
            "NOT organic_lead OR campaign_id IS NULL",
        )


def downgrade() -> None:
    op.drop_constraint(
        CONSTRAINT_NAME,
        "leads",
        type_="check",
    )
