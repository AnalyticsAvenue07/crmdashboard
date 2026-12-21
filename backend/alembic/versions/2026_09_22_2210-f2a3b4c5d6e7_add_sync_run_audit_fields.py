"""Add sync run audit and tracking fields.

Revision ID: f2a3b4c5d6e7
Revises: e1f3a9b7c5d2
Create Date: 2026-09-22 22:10:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "f2a3b4c5d6e7"
down_revision: Union[str, None] = "e1f3a9b7c5d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    existing_columns = {
        column["name"] for column in inspector.get_columns("sync_runs")
    }

    if "trigger_source" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "trigger_source",
                sa.String(),
                nullable=False,
                server_default=sa.text("'MANUAL'"),
            ),
        )

    if "workspace_fetched" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "workspace_fetched",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "campaign_matched" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "campaign_matched",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "campaign_records" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "campaign_records",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "organic_records" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "organic_records",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "records_processed" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "records_processed",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "records_failed" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "records_failed",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "warnings" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "warnings",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )

    if "warning_details" not in existing_columns:
        op.add_column(
            "sync_runs",
            sa.Column(
                "warning_details",
                sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
                nullable=True,
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    existing_columns = {
        column["name"] for column in inspector.get_columns("sync_runs")
    }

    cols_to_drop = [
        "warning_details",
        "warnings",
        "records_failed",
        "records_processed",
        "organic_records",
        "campaign_records",
        "campaign_matched",
        "workspace_fetched",
        "trigger_source",
    ]

    for col in cols_to_drop:
        if col in existing_columns:
            op.drop_column("sync_runs", col)
