"""Preserve every imported Tally definition without losing unsupported fields."""
from alembic import op
import sqlalchemy as sa

revision='0028'
down_revision='0027'
branch_labels=None
depends_on=None


def upgrade():
    op.create_table('tally_source_records',
        sa.Column('id',sa.Integer(),primary_key=True),
        sa.Column('source_file_hash',sa.String(64),nullable=False),
        sa.Column('ordinal',sa.Integer(),nullable=False),
        sa.Column('kind',sa.String(100),nullable=False),
        sa.Column('source_guid',sa.String(128)),sa.Column('name',sa.Text()),
        sa.Column('xml',sa.Text(),nullable=False),
        sa.UniqueConstraint('source_file_hash','ordinal'))
    op.create_index('ix_tally_source_records_source_file_hash','tally_source_records',['source_file_hash'])


def downgrade():
    op.drop_table('tally_source_records')
