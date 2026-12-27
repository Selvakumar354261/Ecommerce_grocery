"""POS customer pricing type and immutable sale type snapshot."""
from alembic import op
import sqlalchemy as sa

revision='0035'
down_revision='0034'
branch_labels=None
depends_on=None

def upgrade():
    for table in ('pos_customers','sales'):
        op.add_column(table,sa.Column('customer_type',sa.String(20),nullable=False,server_default='retailer'))
        op.create_check_constraint('ck_'+table+'_customer_type',table,"customer_type IN ('retailer','wholesaler')")

def downgrade():
    for table in ('sales','pos_customers'):
        op.drop_constraint('ck_'+table+'_customer_type',table,type_='check')
        op.drop_column(table,'customer_type')
