"""Optional address for POS customers."""
from alembic import op
import sqlalchemy as sa

revision='0034'
down_revision='0033'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('pos_customers',sa.Column('address',sa.String(1000),nullable=True))


def downgrade():
    op.drop_column('pos_customers','address')
