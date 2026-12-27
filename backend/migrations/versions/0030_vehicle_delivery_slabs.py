"""Distance charge configuration per vehicle type; existing branch prices unchanged."""
from alembic import op
import sqlalchemy as sa

revision='0030'
down_revision='0029'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('vehicle_types',sa.Column('delivery_slabs',sa.JSON(),nullable=False,server_default='[]'))


def downgrade():
    op.drop_column('vehicle_types','delivery_slabs')
