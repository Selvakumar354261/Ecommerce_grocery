"""Add legacy master storage without changing operational records."""
from alembic import op
import sqlalchemy as sa

revision = '0025'
down_revision = '0024'
branch_labels = None
depends_on = None


def fk(name, target, nullable=True, **kwargs):
    return sa.Column(name, sa.Integer(), sa.ForeignKey(target), nullable=nullable, **kwargs)


def identity():
    return [
        sa.Column('id', sa.Integer(), primary_key=True),
        fk('company_id', 'master_companies.id', False),
        sa.Column('source_guid', sa.String(128), nullable=False),
        sa.Column('source_alter_id', sa.Integer()),
        sa.Column('source_attributes', sa.JSON(), nullable=False, server_default='{}'),
        sa.UniqueConstraint('company_id', 'source_guid'),
    ]


def upgrade():
    op.create_table('master_companies',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('source_key', sa.String(180), nullable=False, unique=True),
        sa.Column('name', sa.String(260), nullable=False),
        sa.Column('financial_year_start', sa.Date()),
        sa.Column('financial_year_end', sa.Date()),
        sa.CheckConstraint('financial_year_end IS NULL OR financial_year_start IS NULL OR financial_year_end >= financial_year_start', name='ck_master_company_dates'))
    op.create_table('master_units', *identity(),
        sa.Column('symbol', sa.String(80), nullable=False),
        sa.Column('formal_name', sa.String(180)),
        sa.Column('decimal_places', sa.Integer(), nullable=False, server_default='0'),
        sa.UniqueConstraint('company_id', 'symbol'),
        sa.CheckConstraint('decimal_places BETWEEN 0 AND 6', name='ck_master_unit_precision'))
    for table, check in [('master_stock_groups', 'ck_master_stock_group_parent'), ('master_ledger_groups', 'ck_master_ledger_group_parent')]:
        op.create_table(table, *identity(), sa.Column('name', sa.String(260), nullable=False),
            fk('parent_id', table+'.id'),
            sa.CheckConstraint('parent_id IS NULL OR parent_id != id', name=check))
    op.create_table('master_ledgers', *identity(),
        sa.Column('name', sa.String(260), nullable=False),
        fk('group_id', 'master_ledger_groups.id'),
        sa.Column('phone', sa.String(100)), sa.Column('mobile', sa.String(100)),
        sa.Column('email', sa.String(260)), sa.Column('address', sa.Text()),
        sa.Column('gstin', sa.String(30)), sa.Column('gst_registration_type', sa.String(100)),
        sa.Column('bill_wise', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('credit_limit', sa.Numeric(20, 4)), sa.Column('credit_days', sa.Integer()),
        fk('customer_id', 'pos_customers.id'), fk('supplier_id', 'suppliers.id'),
        sa.CheckConstraint('credit_limit IS NULL OR credit_limit >= 0', name='ck_master_ledger_credit_limit'),
        sa.CheckConstraint('credit_days IS NULL OR credit_days >= 0', name='ck_master_ledger_credit_days'))
    op.create_table('master_locations', *identity(),
        sa.Column('name', sa.String(260), nullable=False), fk('parent_id', 'master_locations.id'),
        fk('branch_id', 'branches.id'),
        sa.CheckConstraint('parent_id IS NULL OR parent_id != id', name='ck_master_location_parent'))
    op.create_table('master_stock_items', *identity(),
        sa.Column('name', sa.String(260), nullable=False),
        sa.Column('aliases', sa.JSON(), nullable=False, server_default='[]'),
        fk('group_id', 'master_stock_groups.id'), fk('base_unit_id', 'master_units.id'),
        fk('alternate_unit_id', 'master_units.id'),
        sa.Column('conversion_numerator', sa.Numeric(20, 8)),
        sa.Column('conversion_denominator', sa.Numeric(20, 8)),
        fk('variant_id', 'variants.id', unique=True),
        sa.Column('batch_enabled', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('perishable', sa.Boolean(), nullable=False, server_default='false'),
        sa.CheckConstraint('(alternate_unit_id IS NULL AND conversion_numerator IS NULL AND conversion_denominator IS NULL) OR (base_unit_id IS NOT NULL AND alternate_unit_id IS NOT NULL AND alternate_unit_id != base_unit_id AND conversion_numerator IS NOT NULL AND conversion_numerator > 0 AND conversion_denominator IS NOT NULL AND conversion_denominator > 0)', name='ck_master_item_conversion'))
    op.create_table('master_tax_details',
        sa.Column('id', sa.Integer(), primary_key=True),
        fk('stock_item_id', 'master_stock_items.id'), fk('stock_group_id', 'master_stock_groups.id'),
        sa.Column('effective_from', sa.Date(), nullable=False),
        sa.Column('hsn_code', sa.String(32)), sa.Column('taxability', sa.String(100)),
        sa.Column('source_attributes', sa.JSON(), nullable=False, server_default='{}'),
        sa.CheckConstraint('(stock_item_id IS NOT NULL AND stock_group_id IS NULL) OR (stock_item_id IS NULL AND stock_group_id IS NOT NULL)', name='ck_master_tax_owner'))
    op.create_table('master_opening_stock',
        sa.Column('id', sa.Integer(), primary_key=True),
        fk('stock_item_id', 'master_stock_items.id', False), fk('location_id', 'master_locations.id'),
        sa.Column('as_of', sa.Date(), nullable=False),
        sa.Column('quantity', sa.Numeric(20, 6)), sa.Column('alternate_quantity', sa.Numeric(20, 6)),
        sa.Column('rate', sa.Numeric(20, 6)), sa.Column('value', sa.Numeric(20, 4)),
        sa.Column('source_quantity', sa.Text()), sa.Column('source_rate', sa.Text()), sa.Column('source_value', sa.Text()),
        sa.UniqueConstraint('stock_item_id', 'location_id', 'as_of', postgresql_nulls_not_distinct=True))
    op.create_table('master_opening_balances',
        sa.Column('id', sa.Integer(), primary_key=True), fk('ledger_id', 'master_ledgers.id', False),
        sa.Column('as_of', sa.Date(), nullable=False), sa.Column('amount', sa.Numeric(20, 4), nullable=False),
        sa.Column('source_value', sa.Text()), sa.UniqueConstraint('ledger_id', 'as_of'))
    op.create_table('master_voucher_types', *identity(),
        sa.Column('name', sa.String(260), nullable=False), sa.Column('parent_name', sa.String(260)))


def downgrade():
    for table in ('master_voucher_types', 'master_opening_balances', 'master_opening_stock',
                  'master_tax_details', 'master_stock_items', 'master_locations', 'master_ledgers',
                  'master_ledger_groups', 'master_stock_groups', 'master_units', 'master_companies'):
        op.drop_table(table)
