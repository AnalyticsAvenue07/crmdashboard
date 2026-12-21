"""Make telecrm_campaign_id unique.

Revision ID: e1f3a9b7c5d2
Revises: d8e4f6a1b2c3
Create Date: 2026-09-19 23:15:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e1f3a9b7c5d2"
down_revision: Union[str, None] = "d8e4f6a1b2c3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # Remove the existing non-unique index if it exists.
    indexes = {
        index["name"]: index
        for index in inspector.get_indexes("campaigns")
    }

    if "ix_campaigns_telecrm_campaign_id" in indexes:
        op.drop_index(
            "ix_campaigns_telecrm_campaign_id",
            table_name="campaigns",
        )

    # Create the actual unique index.
    op.create_index(
        "uq_campaigns_telecrm_campaign_id",
        "campaigns",
        ["telecrm_campaign_id"],
        unique=True,
    )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    indexes = {
        index["name"]
        for index in inspector.get_indexes("campaigns")
    }

    if "uq_campaigns_telecrm_campaign_id" in indexes:
        op.drop_index(
            "uq_campaigns_telecrm_campaign_id",
            table_name="campaigns",
        )

    if "ix_campaigns_telecrm_campaign_id" not in indexes:
        op.create_index(
            "ix_campaigns_telecrm_campaign_id",
            "campaigns",
            ["telecrm_campaign_id"],
            unique=False,
        )
