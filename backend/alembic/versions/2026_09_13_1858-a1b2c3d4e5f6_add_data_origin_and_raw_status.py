"""Add data_origin, telecrm_current_status_raw, and telecrm_total_count

Revision ID: a1b2c3d4e5f6
Revises: 208a0e54136f
Create Date: 2026-09-13 18:58:00+00:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '208a0e54136f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    leads_cols = [c['name'] for c in inspector.get_columns('leads')]
    
    if 'data_origin' not in leads_cols:
        op.add_column('leads', sa.Column('data_origin', sa.String(), server_default='LIVE_TELECRM', nullable=False))
        op.create_index(op.f('ix_leads_data_origin'), 'leads', ['data_origin'], unique=False)

    if 'telecrm_current_status_raw' not in leads_cols:
        op.add_column('leads', sa.Column('telecrm_current_status_raw', sa.String(), nullable=True))

    sync_cols = [c['name'] for c in inspector.get_columns('sync_runs')]
    if 'telecrm_total_count' not in sync_cols:
        op.add_column('sync_runs', sa.Column('telecrm_total_count', sa.Integer(), server_default='0', nullable=False))

    op.execute(
        "UPDATE leads SET data_origin = 'DEMO' WHERE raw_data->>'source' = 'Demo Seeder' OR raw_data->>'source' LIKE '%Demo%'"
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_leads_data_origin'), table_name='leads')
    op.drop_column('leads', 'data_origin')
    op.drop_column('leads', 'telecrm_current_status_raw')
    op.drop_column('sync_runs', 'telecrm_total_count')
