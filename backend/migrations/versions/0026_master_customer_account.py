"""Link additional party fields to online-only customers without creating POS users."""
from alembic import op
import sqlalchemy as sa
revision = '0026'
down_revision = '0025'
branch_labels = None
depends_on = None

def upgrade():
    op.add_column('master_ledgers', sa.Column('account_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=True))

def downgrade():
    op.drop_column('master_ledgers', 'account_id')
