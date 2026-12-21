"""Allow organic lead status history without a campaign.

Revision ID: 9f2a7c1d4e6b
Revises: b3c4d5e6f7a8
Create Date: 2026-09-19 22:10:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9f2a7c1d4e6b"
down_revision: Union[str, None] = "b3c4d5e6f7a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    columns = {
        column["name"]: column
        for column in inspector.get_columns("lead_status_history")
    }

    if "campaign_id" not in columns:
        raise RuntimeError(
            "Column lead_status_history.campaign_id does not exist."
        )

    current_nullable = columns["campaign_id"]["nullable"]

    if current_nullable is False:
        op.alter_column(
            "lead_status_history",
            "campaign_id",
            existing_type=sa.Integer(),
            existing_nullable=False,
            nullable=True,
        )


def downgrade() -> None:
    conn = op.get_bind()

    null_count = conn.execute(
        sa.text(
            """
            SELECT COUNT(*)
            FROM lead_status_history
            WHERE campaign_id IS NULL
            """
        )
    ).scalar_one()

    if null_count:
        raise RuntimeError(
            "Cannot restore NOT NULL on lead_status_history.campaign_id: "
            f"{null_count} row(s) currently have NULL campaign_id."
        )

    op.alter_column(
        "lead_status_history",
        "campaign_id",
        existing_type=sa.Integer(),
        existing_nullable=True,
        nullable=False,
    )
