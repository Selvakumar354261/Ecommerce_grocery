"""Optional customer ration card number."""
from alembic import op
import sqlalchemy as sa

revision='0036'
down_revision='0035'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('pos_customers',sa.Column('ration_card_number',sa.String(50),nullable=True))

def downgrade():
    op.drop_column('pos_customers','ration_card_number')
