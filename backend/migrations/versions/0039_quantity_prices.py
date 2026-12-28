"""Separate retail and wholesale quantity price thresholds."""
from alembic import op
import sqlalchemy as sa

revision='0039'
down_revision='0038'
branch_labels=None
depends_on=None

def upgrade():
    for field in ('retail_price_slabs','wholesale_price_slabs'):
        op.add_column('variants',sa.Column(field,sa.JSON(),nullable=False,server_default='[]'))

def downgrade():
    op.drop_column('variants','wholesale_price_slabs')
    op.drop_column('variants','retail_price_slabs')
