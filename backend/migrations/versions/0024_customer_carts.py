"""Persistent customer-owned baskets."""
from alembic import op
import sqlalchemy as sa
revision='0024'
down_revision='0023'
branch_labels=None
depends_on=None
def upgrade():
    op.create_table('customer_carts',sa.Column('user_id',sa.Integer(),sa.ForeignKey('users.id'),primary_key=True),sa.Column('items',sa.JSON(),nullable=False),sa.Column('version',sa.Integer(),nullable=False))
def downgrade():
    op.drop_table('customer_carts')
