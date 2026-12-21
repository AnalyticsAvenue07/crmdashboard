"""Add inbound communication fields to communication_logs

Revision ID: b5c6d7e8f9a0
Revises: a1b2c3d4e5f0
Create Date: 2026-11-02 13:00:00.000000+00:00

Adds:
  - direction     VARCHAR(10) NOT NULL DEFAULT 'OUTBOUND'  (OUTBOUND | INBOUND)
  - sender        VARCHAR(255) NULL                        (who sent — lead addr for inbound)
  - received_at   TIMESTAMP WITH TZ NULL                  (when inbound msg arrived)
  - in_reply_to_message_id VARCHAR(500) NULL               (email thread matching)
  - message_type  VARCHAR(50)  NULL DEFAULT 'text'
  - metadata      JSON NULL                                (provider-specific extras)

Also creates:
  - imap_sync_state table to track IMAP polling checkpoint
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'b5c6d7e8f9a0'
down_revision: Union[str, None] = 'a1b2c3d4e5f0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── Extend communication_logs ──────────────────────────────────────────────
    op.add_column(
        'communication_logs',
        sa.Column('direction', sa.String(length=10), nullable=False, server_default='OUTBOUND'),
    )
    op.add_column(
        'communication_logs',
        sa.Column('sender', sa.String(length=255), nullable=True),
    )
    op.add_column(
        'communication_logs',
        sa.Column('received_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        'communication_logs',
        sa.Column('in_reply_to_message_id', sa.String(length=500), nullable=True),
    )
    op.add_column(
        'communication_logs',
        sa.Column('message_type', sa.String(length=50), nullable=True, server_default='text'),
    )
    op.add_column(
        'communication_logs',
        sa.Column(
            'message_metadata',
            sa.JSON(),
            nullable=True,
        ),
    )

    # Indexes for inbound lookups
    op.create_index('ix_comm_log_direction', 'communication_logs', ['direction'], unique=False)
    op.create_index('ix_comm_log_sender', 'communication_logs', ['sender'], unique=False)
    op.create_index(
        'ix_comm_log_provider_msg_channel',
        'communication_logs',
        ['provider_message_id', 'channel'],
        unique=False,
    )
    op.create_index(
        'ix_comm_log_in_reply_to',
        'communication_logs',
        ['in_reply_to_message_id'],
        unique=False,
    )

    # ── IMAP sync state table ──────────────────────────────────────────────────
    op.create_table(
        'imap_sync_state',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('mailbox', sa.String(length=255), nullable=False),
        sa.Column('last_seen_uid', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_polled_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('mailbox', name='uq_imap_sync_state_mailbox'),
    )
    op.create_index('ix_imap_sync_state_mailbox', 'imap_sync_state', ['mailbox'], unique=True)


def downgrade() -> None:
    # Drop imap_sync_state
    op.drop_index('ix_imap_sync_state_mailbox', table_name='imap_sync_state')
    op.drop_table('imap_sync_state')

    # Drop indexes on communication_logs
    op.drop_index('ix_comm_log_in_reply_to', table_name='communication_logs')
    op.drop_index('ix_comm_log_provider_msg_channel', table_name='communication_logs')
    op.drop_index('ix_comm_log_sender', table_name='communication_logs')
    op.drop_index('ix_comm_log_direction', table_name='communication_logs')

    # Drop columns from communication_logs
    op.drop_column('communication_logs', 'message_metadata')
    op.drop_column('communication_logs', 'message_type')
    op.drop_column('communication_logs', 'in_reply_to_message_id')
    op.drop_column('communication_logs', 'received_at')
    op.drop_column('communication_logs', 'sender')
    op.drop_column('communication_logs', 'direction')
