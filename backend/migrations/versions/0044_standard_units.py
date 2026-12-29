"""Every installation starts with the standard units, so products can be added or imported at once.

Until now units came only from the Tally import. Units that already exist are left as they are.
"""
from alembic import op
import sqlalchemy as sa

revision='0044'
down_revision='0043'
branch_labels=None
depends_on=None

UNITS=(('bag','Bag',2),('bndl','Bundle',2),('bot','Bottle',0),('Box','Box',2),('can','Can',2),('dy','Days',2),('grm','Gram',2),('hr','Hours',2),('kg','Kilogram',3),
    ('liter','Litre',2),('milliliter','Millilitre',2),('Min','Minutes',2),('nos','Numbers',2),('pkt','Packet',2),('Point','Points',2),('Tin','Tin',2))

def add_units(connection):
    connection.execute(sa.text("INSERT INTO master_companies (source_key,name) VALUES ('CHINNU-NATIVE','CHINNU Modern Rice Mill & Cattle Feed') ON CONFLICT (source_key) DO NOTHING"))
    company=connection.scalar(sa.text("SELECT id FROM master_companies WHERE source_key='CHINNU-NATIVE'"))
    for symbol,name,places in UNITS:
        connection.execute(sa.text("""INSERT INTO master_units (company_id,source_guid,source_attributes,symbol,formal_name,decimal_places)
            SELECT :company,'STANDARD-UNIT-'||CAST(:symbol AS varchar),'{}',CAST(:symbol AS varchar),:name,:places
            WHERE NOT EXISTS (SELECT 1 FROM master_units WHERE company_id=:company AND lower(symbol)=lower(CAST(:symbol AS varchar)))"""),dict(company=company,symbol=symbol,name=name,places=places))

def upgrade():
    add_units(op.get_bind())

def downgrade():
    pass  # Products may already use these units.
