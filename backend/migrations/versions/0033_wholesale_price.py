"""Separate wholesale selling price; existing price remains the retail price."""
from alembic import op
import sqlalchemy as sa

revision='0033'
down_revision='0032'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('variants',sa.Column('wholesale_price',sa.Numeric(12,2),nullable=True))
    op.create_check_constraint('ck_variant_wholesale_price','variants','wholesale_price IS NULL OR wholesale_price > 0')


def downgrade():
    op.drop_constraint('ck_variant_wholesale_price','variants',type_='check')
    op.drop_column('variants','wholesale_price')
