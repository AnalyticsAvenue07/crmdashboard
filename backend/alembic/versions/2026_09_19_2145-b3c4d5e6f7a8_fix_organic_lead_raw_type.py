"""Fix organic_lead_raw type to string.

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-09-19 21:45:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b3c4d5e6f7a8"
down_revision: Union[str, None] = "a2b3c4d5e6f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    columns = {
        column["name"]: column
        for column in inspector.get_columns("leads")
    }

    if "organic_lead_raw" not in columns:
        raise RuntimeError(
            "Column leads.organic_lead_raw does not exist."
        )

    current_type = str(columns["organic_lead_raw"]["type"]).lower()

    # Only convert when the existing column is JSON/JSONB.
    if "json" in current_type:
        op.alter_column(
            "leads",
            "organic_lead_raw",
            existing_type=sa.JSON(),
            type_=sa.String(),
            existing_nullable=True,
            postgresql_using="""
                CASE
                    WHEN organic_lead_raw IS NULL THEN NULL
                    WHEN jsonb_typeof(organic_lead_raw::jsonb) = 'string'
                        THEN trim(both '"' from organic_lead_raw::text)
                    ELSE organic_lead_raw::text
                END
            """,
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    columns = {
        column["name"]: column
        for column in inspector.get_columns("leads")
    }

    if "organic_lead_raw" not in columns:
        return

    current_type = str(columns["organic_lead_raw"]["type"]).lower()

    if "character" in current_type or "varchar" in current_type:
        op.alter_column(
            "leads",
            "organic_lead_raw",
            existing_type=sa.String(),
            type_=sa.JSON(),
            existing_nullable=True,
            postgresql_using="""
                CASE
                    WHEN organic_lead_raw IS NULL THEN NULL
                    ELSE to_jsonb(organic_lead_raw)
                END
            """,
        )
