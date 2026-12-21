"""Add complete assignee model fields.

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-09-15 19:00:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


# ---------------------------------------------------------------------------
# Alembic revision identifiers
# ---------------------------------------------------------------------------

revision: str = "e6f7a8b9c0d1"
down_revision: Union[str, None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # -----------------------------------------------------------------------
    # 1. Read the current assignees schema
    # -----------------------------------------------------------------------

    assignee_columns = {
        column["name"]
        for column in inspector.get_columns("assignees")
    }

    # -----------------------------------------------------------------------
    # 2. Add email
    # -----------------------------------------------------------------------

    if "email" not in assignee_columns:
        op.add_column(
            "assignees",
            sa.Column(
                "email",
                sa.String(),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 3. Add active
    #
    # Existing assignees are active by default.
    # -----------------------------------------------------------------------

    if "active" not in assignee_columns:
        op.add_column(
            "assignees",
            sa.Column(
                "active",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("TRUE"),
            ),
        )

    # -----------------------------------------------------------------------
    # 4. Add raw_data
    # -----------------------------------------------------------------------

    if "raw_data" not in assignee_columns:
        op.add_column(
            "assignees",
            sa.Column(
                "raw_data",
                JSONB(),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 5. Create indexes expected by the SQLAlchemy model
    # -----------------------------------------------------------------------

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_assignees_email
        ON assignees (email)
        """
    )

    # -----------------------------------------------------------------------
    # 6. Backfill email for existing assignees
    #
    # In the existing production data, the TeleCRM assignee identifier may
    # itself be an email, e.g. ceo@analyticsavenue.in.
    #
    # Only populate email when telecrm_assignee_id is email-shaped.
    # -----------------------------------------------------------------------

    op.execute(
        """
        UPDATE assignees
        SET email = telecrm_assignee_id
        WHERE email IS NULL
          AND telecrm_assignee_id IS NOT NULL
          AND POSITION('@' IN telecrm_assignee_id) > 1
        """
    )

    # -----------------------------------------------------------------------
    # 7. Backfill raw_data for existing assignees
    # -----------------------------------------------------------------------

    op.execute(
        """
        UPDATE assignees
        SET raw_data =
            jsonb_build_object(
                'employeeid',
                telecrm_assignee_id,
                'name',
                name,
                'email',
                email,
                'source',
                'telecrm_sync'
            )
        WHERE raw_data IS NULL
        """
    )

    # -----------------------------------------------------------------------
    # 8. Ensure existing assignees are active
    # -----------------------------------------------------------------------

    op.execute(
        """
        UPDATE assignees
        SET active = TRUE
        WHERE active IS NULL
        """  
    )

    # -----------------------------------------------------------------------
    # 9. Remove the server default after migration
    #
    # The SQLAlchemy model controls the application default.
    # -----------------------------------------------------------------------

    try:
        op.alter_column(
            "assignees",
            "active",
            server_default=None,
        )
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    # Remove email index first.
    op.execute(
        "DROP INDEX IF EXISTS ix_assignees_email"
    )

    inspector = sa.inspect(op.get_bind())

    assignee_columns = {
        column["name"]
        for column in inspector.get_columns("assignees")
    }

    if "raw_data" in assignee_columns:
        op.drop_column(
            "assignees",
            "raw_data",
        )

    if "active" in assignee_columns:
        op.drop_column(
            "assignees",
            "active",
        )

    if "email" in assignee_columns:
        op.drop_column(
            "assignees",
            "email",
        )
