"""Admin-configured online promotions and immutable order discount snapshots."""
from alembic import op
import sqlalchemy as sa
revision='0027'
down_revision='0026'
branch_labels=None
depends_on=None

def upgrade():
    op.create_table('offers',sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('name',sa.String(120),nullable=False),sa.Column('code',sa.String(40),unique=True),
        sa.Column('discount_type',sa.String(20),nullable=False),sa.Column('value',sa.Numeric(12,2),nullable=False),
        sa.Column('min_spend',sa.Numeric(12,2),nullable=False,server_default='0'),sa.Column('max_discount',sa.Numeric(12,2)),
        sa.Column('branch_ids',sa.JSON(),nullable=False,server_default='[]'),sa.Column('product_ids',sa.JSON(),nullable=False,server_default='[]'),
        sa.Column('starts_at',sa.DateTime(timezone=True)),sa.Column('ends_at',sa.DateTime(timezone=True)),
        sa.Column('total_limit',sa.Integer()),sa.Column('per_customer_limit',sa.Integer()),
        sa.Column('active',sa.Boolean(),nullable=False,server_default='true'),
        sa.CheckConstraint("discount_type IN ('fixed','percent') AND value > 0 AND (discount_type != 'percent' OR value <= 99) AND min_spend >= 0 AND (max_discount IS NULL OR max_discount > 0) AND (total_limit IS NULL OR total_limit > 0) AND (per_customer_limit IS NULL OR per_customer_limit > 0) AND (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)",name='ck_offer_rules'))
    for column in [sa.Column('discount',sa.Numeric(12,2),nullable=False,server_default='0'),
                   sa.Column('offer_id',sa.Integer(),sa.ForeignKey('offers.id')),
                   sa.Column('offer_name',sa.String(120)),sa.Column('voucher_code',sa.String(40))]:
        op.add_column('orders',column)
    op.create_table('offer_redemptions',sa.Column('order_id',sa.Integer(),sa.ForeignKey('orders.id'),primary_key=True),
        sa.Column('offer_id',sa.Integer(),sa.ForeignKey('offers.id'),nullable=False,index=True),
        sa.Column('user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=False,index=True),
        sa.Column('discount',sa.Numeric(12,2),nullable=False),sa.Column('created_at',sa.DateTime(timezone=True),nullable=False),
        sa.CheckConstraint('discount > 0',name='ck_offer_redemption_discount'))

def downgrade():
    op.drop_table('offer_redemptions')
    for name in ('voucher_code','offer_name','offer_id','discount'):op.drop_column('orders',name)
    op.drop_table('offers')
