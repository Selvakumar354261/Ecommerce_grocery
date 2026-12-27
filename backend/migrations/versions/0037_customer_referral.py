"""Optional referring customer mobile number for POS customer records."""
from alembic import op
import sqlalchemy as sa

revision='0037'
down_revision='0036'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('pos_customers',sa.Column('referred_by_mobile',sa.String(10),nullable=True))
    op.create_check_constraint('ck_pos_customer_no_self_referral','pos_customers','referred_by_mobile IS NULL OR referred_by_mobile <> mobile')

def downgrade():
    op.drop_constraint('ck_pos_customer_no_self_referral','pos_customers',type_='check')
    op.drop_column('pos_customers','referred_by_mobile')
