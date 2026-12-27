"""Per-product percentage overrides within versioned cashier commission rules."""
from alembic import op
import sqlalchemy as sa

revision='0032'
down_revision='0031'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('cashier_commission_rules',sa.Column('product_rates',sa.JSON(),nullable=False,server_default='[]'))


def downgrade():
    op.drop_column('cashier_commission_rules','product_rates')
