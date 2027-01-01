"""GSTIN of each branch, printed on its receipts."""
from alembic import op
import sqlalchemy as sa

revision='0047'
down_revision='0046'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('branches',sa.Column('gstin',sa.String(15),nullable=False,server_default=''))

def downgrade():
    op.drop_column('branches','gstin')
