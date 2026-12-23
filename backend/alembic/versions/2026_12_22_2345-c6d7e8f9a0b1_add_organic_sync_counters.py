"""Add granular organic sync counters to sync_runs and organic_sync_runs.

Revision ID: c6d7e8f9a0b1
Revises: b5c6d7e8f9a0
Create Date: 2026-12-22 23:45:00+00:00

Non-destructive, additive migration:
- Adds organic_detected, organic_conflicts, organic_inserted, organic_updated,
  organic_skipped, organic_failed columns (INTEGER NOT NULL DEFAULT 0) to
  sync_runs and organic_sync_runs.
- Adds warning_details JSON/JSONB column (nullable) to organic_sync_runs.
- Preserves all existing data and constraints (including ck_leads_organic_without_campaign).
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c6d7e8f9a0b1"
down_revision: Union[str, None] = "b5c6d7e8f9a0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ORGANIC_COUNTER_COLUMNS = [
    "organic_detected",
    "organic_conflicts",
    "organic_inserted",
    "organic_updated",
    "organic_skipped",
    "organic_failed",
]


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # 1. sync_runs
    sync_run_cols = {c["name"] for c in inspector.get_columns("sync_runs")}
    for col in ORGANIC_COUNTER_COLUMNS:
        if col not in sync_run_cols:
            op.add_column(
                "sync_runs",
                sa.Column(
                    col,
                    sa.Integer(),
                    nullable=False,
                    server_default=sa.text("0"),
                ),
            )

    # 2. organic_sync_runs
    organic_run_cols = {c["name"] for c in inspector.get_columns("organic_sync_runs")}
    for col in ORGANIC_COUNTER_COLUMNS:
        if col not in organic_run_cols:
            op.add_column(
                "organic_sync_runs",
                sa.Column(
                    col,
                    sa.Integer(),
                    nullable=False,
                    server_default=sa.text("0"),
                ),
            )
    if "warning_details" not in organic_run_cols:
        op.add_column(
            "organic_sync_runs",
            sa.Column(
                "warning_details",
                sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
                nullable=True,
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    organic_run_cols = {c["name"] for c in inspector.get_columns("organic_sync_runs")}
    if "warning_details" in organic_run_cols:
        op.drop_column("organic_sync_runs", "warning_details")
    for col in reversed(ORGANIC_COUNTER_COLUMNS):
        if col in organic_run_cols:
            op.drop_column("organic_sync_runs", col)

    sync_run_cols = {c["name"] for c in inspector.get_columns("sync_runs")}
    for col in reversed(ORGANIC_COUNTER_COLUMNS):
        if col in sync_run_cols:
            op.drop_column("sync_runs", col)
