"""Referral reward ledger and invoice discount snapshots."""
from alembic import op
import sqlalchemy as sa

revision='0038'
down_revision='0037'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('sales',sa.Column('subtotal',sa.Numeric(12,2),nullable=True))
    op.add_column('sales',sa.Column('reward_discount',sa.Numeric(12,2),nullable=False,server_default='0'))
    op.add_column('sale_items',sa.Column('reward_discount',sa.Numeric(12,2),nullable=False,server_default='0'))
    op.create_table('referral_reward_entries',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('mobile',sa.String(10),nullable=False),
        sa.Column('sale_id',sa.Integer(),sa.ForeignKey('sales.id'),nullable=False),
        sa.Column('buyer_id',sa.Integer(),sa.ForeignKey('pos_customers.id'),nullable=True),
        sa.Column('kind',sa.String(30),nullable=False),
        sa.Column('amount',sa.Numeric(14,2),nullable=False),
        sa.Column('operation_key',sa.String(120),nullable=False,unique=True),
        sa.Column('details',sa.JSON(),nullable=False),
        sa.Column('created_at',sa.DateTime(timezone=True),nullable=False))
    for field in ('mobile','sale_id','buyer_id'):op.create_index('ix_referral_reward_entries_'+field,'referral_reward_entries',[field])

def downgrade():
    op.drop_table('referral_reward_entries')
    op.drop_column('sale_items','reward_discount')
    op.drop_column('sales','reward_discount')
    op.drop_column('sales','subtotal')
