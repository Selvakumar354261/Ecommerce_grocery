"""Shop expenses with an optional photo of the bill."""
from alembic import op
import sqlalchemy as sa

revision='0043'
down_revision='0042'
branch_labels=None
depends_on=None

def upgrade():
    op.create_table('expenses',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('branch_id',sa.Integer(),sa.ForeignKey('branches.id'),nullable=False),
        sa.Column('category',sa.String(40),nullable=False),
        sa.Column('amount',sa.Numeric(12,2),nullable=False),
        sa.Column('spent_on',sa.Date(),nullable=False),
        sa.Column('paid_to',sa.String(120),nullable=False),
        sa.Column('note',sa.String(500),nullable=False),
        sa.Column('method',sa.String(10),nullable=False),
        sa.Column('shift_id',sa.Integer(),sa.ForeignKey('shifts.id')),
        sa.Column('created_by',sa.Integer(),sa.ForeignKey('users.id')),
        sa.Column('created_at',sa.DateTime(timezone=True),nullable=False),
        sa.Column('removed_by',sa.Integer(),sa.ForeignKey('users.id')),
        sa.Column('removed_at',sa.DateTime(timezone=True)),
        sa.Column('remove_reason',sa.String(300)),
        sa.CheckConstraint('amount > 0',name='ck_expense_amount'),
        sa.CheckConstraint("method IN ('cash','upi','card','bank')",name='ck_expense_method'),
        sa.CheckConstraint("shift_id IS NULL OR method='cash'",name='ck_expense_till_cash'))
    op.create_index('ix_expenses_branch_day','expenses',['branch_id','spent_on'])
    op.create_index('ix_expenses_shift_id','expenses',['shift_id'])
    op.create_table('expense_bills',
        sa.Column('expense_id',sa.Integer(),sa.ForeignKey('expenses.id'),primary_key=True),
        sa.Column('name',sa.String(200),nullable=False),
        sa.Column('content',sa.LargeBinary(),nullable=False))

def downgrade():
    op.drop_table('expense_bills');op.drop_table('expenses')
