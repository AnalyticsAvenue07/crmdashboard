"""Add RBAC authentication tables: users, user_sessions, auth_audit_logs.

Revision ID: d7e8f9a0b1c2
Revises: c6d7e8f9a0b1
Create Date: 2026-12-26 21:30:00+00:00

Non-destructive, additive migration:
- Creates `users` table for RBAC accounts (separate from TeleCRM synced `assignees`).
- Creates `user_sessions` table storing SHA-256 hashes of opaque session tokens.
- Creates `auth_audit_logs` table for immutable auth and privilege-change auditing.
- Preserves all existing CRM tables, constraints, and records.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "d7e8f9a0b1c2"
down_revision: Union[str, None] = "c6d7e8f9a0b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())

    if "users" not in existing_tables:
        op.create_table(
            "users",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("full_name", sa.String(length=150), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("password_hash", sa.String(length=255), nullable=False),
            sa.Column("role", sa.String(length=20), nullable=True),
            sa.Column("account_status", sa.String(length=20), nullable=False, server_default=sa.text("'PENDING'")),
            sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("rejection_reason", sa.String(length=500), nullable=True),
            sa.Column("suspension_reason", sa.String(length=500), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("approved_by", sa.Integer(), nullable=True),
            sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["approved_by"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.CheckConstraint(
                "role IS NULL OR role IN ('SUPER_ADMIN', 'ADMIN', 'ASSIGNEE')",
                name="ck_users_role_valid",
            ),
            sa.CheckConstraint(
                "account_status IN ('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED')",
                name="ck_users_status_valid",
            ),
            sa.CheckConstraint(
                "account_status != 'ACTIVE' OR role IS NOT NULL",
                name="ck_users_active_has_role",
            ),
        )
        op.create_index("ix_users_id", "users", ["id"], unique=False)
        op.create_index("ix_users_email", "users", ["email"], unique=True)
        op.create_index("ix_users_role", "users", ["role"], unique=False)
        op.create_index("ix_users_account_status", "users", ["account_status"], unique=False)
        op.create_index("ix_users_status_role", "users", ["account_status", "role"], unique=False)

    if "user_sessions" not in existing_tables:
        op.create_table(
            "user_sessions",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("csrf_token", sa.String(length=64), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=500), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_user_sessions_id", "user_sessions", ["id"], unique=False)
        op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"], unique=False)
        op.create_index("ix_user_sessions_token_hash", "user_sessions", ["token_hash"], unique=True)
        op.create_index("ix_user_sessions_expires_at", "user_sessions", ["expires_at"], unique=False)
        op.create_index("ix_user_sessions_user_active", "user_sessions", ["user_id", "revoked_at"], unique=False)

    if "auth_audit_logs" not in existing_tables:
        json_type = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")
        op.create_table(
            "auth_audit_logs",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("actor_user_id", sa.Integer(), nullable=True),
            sa.Column("target_user_id", sa.Integer(), nullable=True),
            sa.Column("action", sa.String(length=64), nullable=False),
            sa.Column("previous_role", sa.String(length=20), nullable=True),
            sa.Column("new_role", sa.String(length=20), nullable=True),
            sa.Column("previous_status", sa.String(length=20), nullable=True),
            sa.Column("new_status", sa.String(length=20), nullable=True),
            sa.Column("details", json_type, nullable=True),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["target_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_auth_audit_logs_id", "auth_audit_logs", ["id"], unique=False)
        op.create_index("ix_auth_audit_logs_actor_user_id", "auth_audit_logs", ["actor_user_id"], unique=False)
        op.create_index("ix_auth_audit_logs_target_user_id", "auth_audit_logs", ["target_user_id"], unique=False)
        op.create_index("ix_auth_audit_logs_action", "auth_audit_logs", ["action"], unique=False)
        op.create_index("ix_auth_audit_logs_created_at", "auth_audit_logs", ["created_at"], unique=False)
        op.create_index("ix_auth_audit_target_created", "auth_audit_logs", ["target_user_id", "created_at"], unique=False)
        op.create_index("ix_auth_audit_action_created", "auth_audit_logs", ["action", "created_at"], unique=False)


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())

    if "auth_audit_logs" in existing_tables:
        op.drop_table("auth_audit_logs")
    if "user_sessions" in existing_tables:
        op.drop_table("user_sessions")
    if "users" in existing_tables:
        op.drop_table("users")
