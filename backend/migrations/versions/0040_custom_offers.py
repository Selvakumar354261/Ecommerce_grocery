"""Customised offers for the counter and the online shop."""
from alembic import op
import sqlalchemy as sa

revision='0040'
down_revision='0039'
branch_labels=None
depends_on=None

COMMON="min_spend >= 0 AND (max_discount IS NULL OR max_discount > 0) AND (total_limit IS NULL OR total_limit > 0) AND (per_customer_limit IS NULL OR per_customer_limit > 0) AND (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)"
OLD="discount_type IN ('fixed','percent') AND value > 0 AND (discount_type != 'percent' OR value <= 99) AND "+COMMON
NEW="discount_type IN ('fixed','percent','buy_get','combo','tiers') AND (discount_type = 'tiers') = (value IS NULL) AND (value IS NULL OR value > 0) AND (discount_type != 'percent' OR value <= 99) AND (discount_type != 'buy_get' OR value <= 100) AND channel IN ('both','counter','online') AND customer_group IN ('all','new','retailer','wholesaler','selected') AND "+COMMON

def upgrade():
    op.add_column('offers',sa.Column('rules',sa.JSON(),nullable=False,server_default='{}'))
    op.add_column('offers',sa.Column('categories',sa.JSON(),nullable=False,server_default='[]'))
    op.add_column('offers',sa.Column('variant_ids',sa.JSON(),nullable=False,server_default='[]'))
    # Offers made before this version were promised for online orders only.
    op.add_column('offers',sa.Column('channel',sa.String(20),nullable=False,server_default='online'))
    op.alter_column('offers','channel',server_default='both')
    op.add_column('offers',sa.Column('customer_group',sa.String(20),nullable=False,server_default='all'))
    op.add_column('offers',sa.Column('customer_mobiles',sa.JSON(),nullable=False,server_default='[]'))
    op.alter_column('offers','value',existing_type=sa.Numeric(12,2),nullable=True)
    op.drop_constraint('ck_offer_rules','offers',type_='check')
    op.create_check_constraint('ck_offer_rules','offers',NEW)

    op.add_column('sales',sa.Column('offer_id',sa.Integer(),sa.ForeignKey('offers.id',name='fk_sales_offer'),nullable=True))
    op.add_column('sales',sa.Column('offer_name',sa.String(120),nullable=True))
    op.add_column('sales',sa.Column('voucher_code',sa.String(40),nullable=True))
    op.add_column('sales',sa.Column('offer_discount',sa.Numeric(12,2),nullable=False,server_default='0'))
    op.add_column('sale_items',sa.Column('offer_discount',sa.Numeric(12,2),nullable=False,server_default='0'))

    # A use can now belong to an online order or to a counter bill.
    op.execute('ALTER TABLE offer_redemptions DROP CONSTRAINT offer_redemptions_pkey')
    op.execute('ALTER TABLE offer_redemptions ADD COLUMN id SERIAL PRIMARY KEY')
    op.alter_column('offer_redemptions','order_id',existing_type=sa.Integer(),nullable=True)
    op.alter_column('offer_redemptions','user_id',existing_type=sa.Integer(),nullable=True)
    op.add_column('offer_redemptions',sa.Column('sale_id',sa.Integer(),sa.ForeignKey('sales.id',name='fk_offer_redemptions_sale'),nullable=True))
    op.add_column('offer_redemptions',sa.Column('mobile',sa.String(20),nullable=True))
    op.execute('UPDATE offer_redemptions r SET mobile=u.phone FROM users u WHERE u.id=r.user_id')
    op.create_unique_constraint('uq_offer_redemption_order','offer_redemptions',['order_id'])
    op.create_unique_constraint('uq_offer_redemption_sale','offer_redemptions',['sale_id'])
    op.create_index('ix_offer_redemptions_mobile','offer_redemptions',['mobile'])
    op.create_check_constraint('ck_offer_redemption_source','offer_redemptions','(order_id IS NULL) != (sale_id IS NULL)')

def downgrade():
    # Older versions cannot hold these offers. Stop instead of losing them.
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM offers WHERE discount_type NOT IN ('fixed','percent') OR channel != 'online' OR customer_group != 'all' OR categories::text != '[]' OR variant_ids::text != '[]' OR rules::text != '{}'")) or op.get_bind().scalar(sa.text('SELECT count(*) FROM offer_redemptions WHERE sale_id IS NOT NULL')):
        raise RuntimeError('Customised offers or counter offer uses exist. Restore a backup instead of downgrading.')
    op.drop_constraint('ck_offer_redemption_source','offer_redemptions',type_='check')
    op.drop_index('ix_offer_redemptions_mobile','offer_redemptions')
    op.drop_constraint('uq_offer_redemption_order','offer_redemptions',type_='unique')
    op.drop_column('offer_redemptions','mobile')
    op.drop_column('offer_redemptions','sale_id')
    op.drop_column('offer_redemptions','id')
    op.alter_column('offer_redemptions','user_id',existing_type=sa.Integer(),nullable=False)
    op.create_primary_key('offer_redemptions_pkey','offer_redemptions',['order_id'])
    op.drop_column('sale_items','offer_discount')
    for field in ('offer_discount','voucher_code','offer_name','offer_id'):op.drop_column('sales',field)
    op.drop_constraint('ck_offer_rules','offers',type_='check')
    op.alter_column('offers','value',existing_type=sa.Numeric(12,2),nullable=False)
    for field in ('customer_mobiles','customer_group','channel','variant_ids','categories','rules'):op.drop_column('offers',field)
    op.create_check_constraint('ck_offer_rules','offers',OLD)
