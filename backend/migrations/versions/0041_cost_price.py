"""What each selling option costs the shop to buy."""
from alembic import op
import sqlalchemy as sa

revision='0041'
down_revision='0040'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('variants',sa.Column('cost_price',sa.Numeric(12,2),nullable=True))
    op.create_check_constraint('ck_variant_cost_price','variants','cost_price IS NULL OR cost_price > 0')
    # Only a price that was really paid is filled in: the newest purchase that has been received.
    op.execute("""UPDATE variants SET cost_price=paid.unit_cost FROM (
        SELECT DISTINCT ON (variant_id) variant_id,unit_cost FROM purchases WHERE received > 0 AND unit_cost > 0 ORDER BY variant_id,id DESC
    ) paid WHERE paid.variant_id=variants.id""")

def downgrade():
    op.drop_constraint('ck_variant_cost_price','variants',type_='check')
    op.drop_column('variants','cost_price')
