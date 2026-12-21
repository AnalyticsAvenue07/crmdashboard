"""Add sync run tracking fields.

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-09-15
"""

from alembic import op
import sqlalchemy as sa


revision = "b2c3d4e5f6a7"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "sync_runs",
        sa.Column(
            "expected_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "sync_runs",
        sa.Column(
            "missing_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "sync_runs",
        sa.Column(
            "duplicate_records",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "sync_runs",
        sa.Column(
            "sync_status_detail",
            sa.String(),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("sync_runs", "sync_status_detail")
    op.drop_column("sync_runs", "duplicate_records")
    op.drop_column("sync_runs", "missing_records")
    op.drop_column("sync_runs", "expected_records")
