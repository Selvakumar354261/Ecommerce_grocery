"""The vehicle the branch chooses for a home delivery, which sets its charge."""
from alembic import op
import sqlalchemy as sa

revision='0046'
down_revision='0045'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('orders',sa.Column('vehicle_type_id',sa.Integer(),sa.ForeignKey('vehicle_types.id',name='fk_orders_vehicle_type')))
    op.add_column('orders',sa.Column('vehicle_name',sa.String(80)))
    op.add_column('orders',sa.Column('vehicle_priced',sa.Boolean(),nullable=False,server_default='false'))

def downgrade():
    op.drop_column('orders','vehicle_priced')
    op.drop_column('orders','vehicle_name')
    op.drop_column('orders','vehicle_type_id')
