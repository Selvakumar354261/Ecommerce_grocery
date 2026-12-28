"""Effective-dated cashier commission rules and immutable daily confirmations."""
from alembic import op
import sqlalchemy as sa

revision='0031'
down_revision='0030'
branch_labels=None
depends_on=None


def upgrade():
    op.create_table('cashier_commission_rules',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('cashier_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=False),
        sa.Column('effective_date',sa.Date(),nullable=False),
        sa.Column('percentage',sa.Numeric(5,2),nullable=False),
        sa.Column('product_ids',sa.JSON(),nullable=False,server_default='[]'),
        sa.Column('created_by',sa.Integer(),sa.ForeignKey('users.id'),nullable=False),
        sa.Column('created_at',sa.DateTime(timezone=True),nullable=False),
        sa.CheckConstraint('percentage >= 0 AND percentage <= 100',name='ck_cashier_commission_percentage'))
    for field in ('cashier_id','effective_date'):op.create_index('ix_cashier_commission_rules_'+field,'cashier_commission_rules',[field])
    op.create_table('cashier_commission_days',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('cashier_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=False),
        sa.Column('branch_id',sa.Integer(),sa.ForeignKey('branches.id'),nullable=False),
        sa.Column('earning_date',sa.Date(),nullable=False),
        sa.Column('gross_sales',sa.Numeric(14,2),nullable=False),
        sa.Column('eligible_sales',sa.Numeric(14,2),nullable=False),
        sa.Column('commission',sa.Numeric(14,2),nullable=False),
        sa.Column('fingerprint',sa.String(64),nullable=False),
        sa.Column('snapshot',sa.JSON(),nullable=False),
        sa.Column('approved_by',sa.Integer(),sa.ForeignKey('users.id'),nullable=False),
        sa.Column('approved_at',sa.DateTime(timezone=True),nullable=False),
        sa.Column('note',sa.String(500),nullable=False),
        sa.UniqueConstraint('cashier_id','branch_id','earning_date',name='uq_cashier_commission_day'),
        sa.CheckConstraint('gross_sales >= 0 AND eligible_sales >= 0 AND commission >= 0',name='ck_cashier_commission_amounts'))
    for field in ('cashier_id','branch_id','earning_date'):op.create_index('ix_cashier_commission_days_'+field,'cashier_commission_days',[field])


def downgrade():
    op.drop_table('cashier_commission_days')
    op.drop_table('cashier_commission_rules')
