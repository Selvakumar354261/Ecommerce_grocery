"""Products of each supplier, and supplier bills that are read into purchases."""
from alembic import op
import sqlalchemy as sa

revision='0042'
down_revision='0041'
branch_labels=None
depends_on=None

def when(name,nullable=True):return sa.Column(name,sa.DateTime(timezone=True),nullable=nullable)

def upgrade():
    op.create_table('supplier_products',
        sa.Column('supplier_id',sa.Integer(),sa.ForeignKey('suppliers.id'),primary_key=True),
        sa.Column('variant_id',sa.Integer(),sa.ForeignKey('variants.id'),primary_key=True))
    op.execute('INSERT INTO supplier_products (supplier_id,variant_id) SELECT DISTINCT supplier_id,variant_id FROM purchases')
    op.create_table('supplier_item_matches',
        sa.Column('supplier_id',sa.Integer(),sa.ForeignKey('suppliers.id'),primary_key=True),
        sa.Column('item_key',sa.String(400),primary_key=True),
        sa.Column('variant_id',sa.Integer(),sa.ForeignKey('variants.id'),nullable=False),
        sa.Column('factor',sa.Numeric(18,8),nullable=False))
    op.create_table('purchase_invoice_files',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('name',sa.String(200),nullable=False),
        sa.Column('sha256',sa.String(64),nullable=False),
        sa.Column('content',sa.LargeBinary(),nullable=False),
        when('created_at',False))
    op.create_index('ix_purchase_invoice_files_sha256','purchase_invoice_files',['sha256'])
    op.create_table('purchase_invoices',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('branch_id',sa.Integer(),sa.ForeignKey('branches.id'),nullable=False),
        sa.Column('file_id',sa.Integer(),sa.ForeignKey('purchase_invoice_files.id'),nullable=False),
        sa.Column('file_position',sa.Integer(),nullable=False),
        sa.Column('supplier_id',sa.Integer(),sa.ForeignKey('suppliers.id')),
        sa.Column('supplier_text',sa.String(180),nullable=False),
        sa.Column('supplier_gstin',sa.String(30),nullable=False),
        sa.Column('invoice_number',sa.String(60),nullable=False),
        sa.Column('invoice_date',sa.Date()),
        sa.Column('total',sa.Numeric(14,2)),
        sa.Column('status',sa.String(20),nullable=False),
        sa.Column('warnings',sa.JSON(),nullable=False),
        sa.Column('created_by',sa.Integer(),sa.ForeignKey('users.id')),when('created_at',False),
        sa.Column('confirmed_by',sa.Integer(),sa.ForeignKey('users.id')),when('confirmed_at'),
        sa.Column('cancelled_by',sa.Integer(),sa.ForeignKey('users.id')),when('cancelled_at'),
        sa.CheckConstraint("status IN ('draft','confirmed','cancelled','removed')",name='ck_purchase_invoice_status'))
    op.create_index('ix_purchase_invoices_branch_id','purchase_invoices',['branch_id'])
    op.create_index('uq_confirmed_supplier_invoice','purchase_invoices',['supplier_id',sa.text('lower(invoice_number)')],unique=True,postgresql_where=sa.text("status='confirmed' AND invoice_number<>''"))
    op.create_table('purchase_invoice_lines',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('invoice_id',sa.Integer(),sa.ForeignKey('purchase_invoices.id'),nullable=False),
        sa.Column('description',sa.String(300),nullable=False),
        sa.Column('pack',sa.String(80),nullable=False),
        sa.Column('code',sa.String(60),nullable=False),
        sa.Column('unit',sa.String(20),nullable=False),
        sa.Column('quantity',sa.Numeric(14,3),nullable=False),
        sa.Column('free',sa.Numeric(14,3),nullable=False),
        sa.Column('weight',sa.Numeric(14,3)),
        sa.Column('rate',sa.Numeric(16,4),nullable=False),
        sa.Column('amount',sa.Numeric(16,2),nullable=False),
        sa.Column('warnings',sa.JSON(),nullable=False),
        sa.Column('purchase_id',sa.Integer(),sa.ForeignKey('purchases.id')),
        sa.Column('product_name',sa.String(300),nullable=False),
        sa.Column('previous_cost',sa.Numeric(12,2)))
    op.create_index('ix_purchase_invoice_lines_invoice_id','purchase_invoice_lines',['invoice_id'])

def downgrade():
    for table in ('purchase_invoice_lines','purchase_invoices','purchase_invoice_files','supplier_item_matches','supplier_products'):op.drop_table(table)
