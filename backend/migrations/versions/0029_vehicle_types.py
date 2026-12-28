"""Administrator-managed shared vehicle types."""
from alembic import op
import sqlalchemy as sa

revision='0029'
down_revision='0028'
branch_labels=None
depends_on=None


def upgrade():
    op.create_table('vehicle_types',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('name',sa.String(80),nullable=False),
        sa.Column('name_key',sa.String(240),nullable=False,unique=True),
        sa.Column('active',sa.Boolean(),nullable=False,server_default='true'),
        sa.Column('created_at',sa.DateTime(timezone=True),nullable=False))


def downgrade():
    op.drop_table('vehicle_types')
