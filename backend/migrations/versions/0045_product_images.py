"""Photos of products for the online shop and the till."""
from alembic import op
import sqlalchemy as sa

revision='0045'
down_revision='0044'
branch_labels=None
depends_on=None

def upgrade():
    op.create_table('product_images',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('product_id',sa.Integer(),sa.ForeignKey('products.id'),nullable=False),
        sa.Column('position',sa.Integer(),nullable=False),
        sa.Column('sha256',sa.String(64),nullable=False),
        sa.Column('small',sa.LargeBinary(),nullable=False),
        sa.Column('large',sa.LargeBinary(),nullable=False),
        sa.Column('created_by',sa.Integer(),sa.ForeignKey('users.id')),
        sa.Column('created_at',sa.DateTime(timezone=True),nullable=False),
        sa.UniqueConstraint('product_id','sha256',name='uq_product_image_once'))

def downgrade():
    op.drop_table('product_images')
