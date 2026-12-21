"""Add assignees table and lead assignee fields with backfill.

Revision ID: c4d5e6f7a8b9
Revises: b2c3d4e5f6a7
Create Date: 2026-09-15 16:00:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# ---------------------------------------------------------------------------
# Alembic revision identifiers
# ---------------------------------------------------------------------------

revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def format_assignee_name(identifier: str) -> str:
    """Create a readable assignee name from a TeleCRM identifier/email."""
    if not identifier:
        return "Unassigned"

    value = identifier.strip()

    if not value:
        return "Unassigned"

    # Email-style identifier
    if "@" in value:
        local_part = value.split("@", 1)[0].strip()

        if local_part.lower() == "ceo":
            return "Management (CEO)"

        if local_part.lower() == "indconnect":
            return "Indconnect Admin"

        parts = [
            part.capitalize()
            for part in local_part.replace("_", ".").split(".")
            if part
        ]

        return " ".join(parts) if parts else value

    # Non-email identifier
    if value.lower() == "ceo":
        return "Management (CEO)"

    if value.lower() == "indconnect":
        return "Indconnect Admin"

    return value


def extract_assignee_identifier_sql(column_name: str) -> str:
    """
    Build PostgreSQL SQL that extracts an assignee identifier from leads.raw_data.

    We intentionally support several common payload shapes because the exact
    TeleCRM raw-data key may differ between API payload versions.
    """
    return f"""
        NULLIF(
            COALESCE(
                {column_name}->>'assigneeId',
                {column_name}->>'assignee_id',
                {column_name}->>'assignedToId',
                {column_name}->>'assigned_to_id',
                {column_name}->'assignee'->>'id',
                {column_name}->'assignedTo'->>'id',
                {column_name}->'assigned_to'->>'id',
                {column_name}->>'assignee',
                {column_name}->>'assignedTo',
                {column_name}->>'assigned_to'
            ),
            ''
        )
    """


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    tables = inspector.get_table_names()

    # -----------------------------------------------------------------------
    # 1. Create assignees table
    # -----------------------------------------------------------------------

    if "assignees" not in tables:
        op.create_table(
            "assignees",
            sa.Column(
                "id",
                sa.Integer(),
                primary_key=True,
                autoincrement=True,
                nullable=False,
            ),
            sa.Column(
                "telecrm_assignee_id",
                sa.String(),
                nullable=False,
            ),
            sa.Column(
                "name",
                sa.String(),
                nullable=False,
            ),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text("CURRENT_TIMESTAMP"),
            ),
        )

        op.create_unique_constraint(
            "uq_assignees_telecrm_assignee_id",
            "assignees",
            ["telecrm_assignee_id"],
        )

        op.create_index(
            "ix_assignees_telecrm_assignee_id",
            "assignees",
            ["telecrm_assignee_id"],
            unique=False,
        )

        op.create_index(
            "ix_assignees_name",
            "assignees",
            ["name"],
            unique=False,
        )

    # Refresh inspector information after possible table creation.
    inspector = sa.inspect(conn)

    # -----------------------------------------------------------------------
    # 2. Add assignee columns to leads
    # -----------------------------------------------------------------------

    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "assignee_id" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "assignee_id",
                sa.Integer(),
                nullable=True,
            ),
        )

    if "assignee_name" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "assignee_name",
                sa.String(),
                nullable=True,
            ),
        )

    if "telecrm_assignee_id" not in lead_columns:
        op.add_column(
            "leads",
            sa.Column(
                "telecrm_assignee_id",
                sa.String(),
                nullable=True,
            ),
        )

    # -----------------------------------------------------------------------
    # 3. Create indexes on lead assignee fields
    # -----------------------------------------------------------------------

    # PostgreSQL-compatible duplicate-safe index creation.
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_assignee_id
        ON leads (assignee_id)
        """
    )

    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_leads_telecrm_assignee_id
        ON leads (telecrm_assignee_id)
        """
    )

    # -----------------------------------------------------------------------
    # 4. Backfill assignee identifiers from raw_data
    # -----------------------------------------------------------------------

    assignee_expr = extract_assignee_identifier_sql("raw_data")

    op.execute(
        f"""
        UPDATE leads
        SET telecrm_assignee_id = {assignee_expr}
        WHERE telecrm_assignee_id IS NULL
          AND raw_data IS NOT NULL
        """
    )

    # -----------------------------------------------------------------------
    # 5. Create assignee records from distinct lead identifiers
    # -----------------------------------------------------------------------

    result = conn.execute(
        sa.text(
            """
            SELECT DISTINCT telecrm_assignee_id
            FROM leads
            WHERE telecrm_assignee_id IS NOT NULL
              AND BTRIM(telecrm_assignee_id) <> ''
            ORDER BY telecrm_assignee_id
            """
        )
    )

    assignee_ids = [
        row[0]
        for row in result.fetchall()
        if row[0] is not None
        and str(row[0]).strip() != ""
    ]

    for assignee_identifier in assignee_ids:
        assignee_identifier = str(assignee_identifier).strip()

        assignee_name = format_assignee_name(
            assignee_identifier
        )

        conn.execute(
            sa.text(
                """
                INSERT INTO assignees (
                    telecrm_assignee_id,
                    name
                )
                VALUES (
                    :telecrm_assignee_id,
                    :name
                )
                ON CONFLICT (telecrm_assignee_id)
                DO UPDATE SET
                    name = EXCLUDED.name,
                    updated_at = CURRENT_TIMESTAMP
                """
            ),
            {
                "telecrm_assignee_id": assignee_identifier,
                "name": assignee_name,
            },
        )

    # -----------------------------------------------------------------------
    # 6. Backfill leads.assignee_id and leads.assignee_name
    # -----------------------------------------------------------------------

    op.execute(
        """
        UPDATE leads AS l
        SET
            assignee_id = a.id,
            assignee_name = a.name
        FROM assignees AS a
        WHERE l.telecrm_assignee_id = a.telecrm_assignee_id
          AND (
              l.assignee_id IS NULL
              OR l.assignee_name IS NULL
          )
        """
    )

    # -----------------------------------------------------------------------
    # 7. Add foreign key after backfill
    # -----------------------------------------------------------------------

    inspector = sa.inspect(conn)

    existing_foreign_keys = {
        fk.get("name")
        for fk in inspector.get_foreign_keys("leads")
    }

    if "fk_leads_assignee_id_assignees" not in existing_foreign_keys:
        op.create_foreign_key(
            "fk_leads_assignee_id_assignees",
            "leads",
            "assignees",
            ["assignee_id"],
            ["id"],
            ondelete="SET NULL",
        )


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # Remove FK if present.
    existing_foreign_keys = {
        fk.get("name")
        for fk in inspector.get_foreign_keys("leads")
    }

    if "fk_leads_assignee_id_assignees" in existing_foreign_keys:
        op.drop_constraint(
            "fk_leads_assignee_id_assignees",
            "leads",
            type_="foreignkey",
        )

    # Remove indexes.
    op.execute(
        "DROP INDEX IF EXISTS ix_leads_assignee_id"
    )

    op.execute(
        "DROP INDEX IF EXISTS ix_leads_telecrm_assignee_id"
    )

    # Remove lead columns.
    lead_columns = {
        column["name"]
        for column in inspector.get_columns("leads")
    }

    if "assignee_name" in lead_columns:
        op.drop_column("leads", "assignee_name")

    if "telecrm_assignee_id" in lead_columns:
        op.drop_column("leads", "telecrm_assignee_id")

    if "assignee_id" in lead_columns:
        op.drop_column("leads", "assignee_id")

    # Remove assignee table.
    inspector = sa.inspect(conn)

    if "assignees" in inspector.get_table_names():
        op.drop_index(
            "ix_assignees_name",
            table_name="assignees",
        )

        op.drop_index(
            "ix_assignees_telecrm_assignee_id",
            table_name="assignees",
        )

        try:
            op.drop_constraint(
                "uq_assignees_telecrm_assignee_id",
                "assignees",
                type_="unique",
            )
        except Exception:
            pass

        op.drop_table("assignees")
