"""Add communication_logs table

Revision ID: a1b2c3d4e5f0
Revises: f2a3b4c5d6e7
Create Date: 2026-10-28 13:30:00.000000+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f0'
down_revision: Union[str, None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'communication_logs',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('lead_id', sa.Integer(), nullable=False),
        sa.Column('channel', sa.String(length=20), nullable=False),
        sa.Column('recipient', sa.String(length=255), nullable=False),
        sa.Column('subject', sa.String(length=500), nullable=True),
        sa.Column('body', sa.Text(), nullable=True),
        sa.Column('template_id', sa.String(length=100), nullable=True),
        sa.Column('provider_message_id', sa.String(length=255), nullable=True),
        sa.Column('idempotency_key', sa.String(length=64), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('failure_reason', sa.String(length=500), nullable=True),
        sa.Column('requested_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('sent_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['lead_id'], ['leads.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('idempotency_key', name='uq_comm_log_idempotency_key'),
    )
    op.create_index(op.f('ix_communication_logs_id'), 'communication_logs', ['id'], unique=False)
    op.create_index(op.f('ix_communication_logs_lead_id'), 'communication_logs', ['lead_id'], unique=False)
    op.create_index(op.f('ix_communication_logs_channel'), 'communication_logs', ['channel'], unique=False)
    op.create_index(op.f('ix_communication_logs_status'), 'communication_logs', ['status'], unique=False)
    op.create_index(op.f('ix_communication_logs_idempotency_key'), 'communication_logs', ['idempotency_key'], unique=True)
    op.create_index('ix_comm_log_lead_channel', 'communication_logs', ['lead_id', 'channel'], unique=False)
    op.create_index('ix_comm_log_lead_requested', 'communication_logs', ['lead_id', 'requested_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_comm_log_lead_requested', table_name='communication_logs')
    op.drop_index('ix_comm_log_lead_channel', table_name='communication_logs')
    op.drop_index(op.f('ix_communication_logs_idempotency_key'), table_name='communication_logs')
    op.drop_index(op.f('ix_communication_logs_status'), table_name='communication_logs')
    op.drop_index(op.f('ix_communication_logs_channel'), table_name='communication_logs')
    op.drop_index(op.f('ix_communication_logs_lead_id'), table_name='communication_logs')
    op.drop_index(op.f('ix_communication_logs_id'), table_name='communication_logs')
    op.drop_table('communication_logs')
