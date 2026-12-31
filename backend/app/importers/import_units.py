"""One-time, units-only Tally import. Defaults to a read-only dry run."""
import argparse
import json
import xml.etree.ElementTree as ET

from sqlalchemy import func, or_, select, text

from ..core.db import SessionLocal
from ..models.master_models import MasterCompany, MasterUnit
from ..core.services import audit


def parse_units(stream):
    units = {}
    block = None
    records = 0
    for line in stream:
        if '<!DOCTYPE' in line or '<!ENTITY' in line:
            raise ValueError('DTD/entity declarations are not supported.')
        if line.lstrip().startswith('<UNIT '):
            if block is not None: raise ValueError('Nested unit definitions are not supported.')
            block = ''
        if block is not None:
            block += line
            if len(block) > 65536: raise ValueError('Unit definition is too large.')
            if '</UNIT>' not in line: continue
            node = ET.fromstring(block)
            name = (node.get('NAME') or '').strip()
            guid = (node.findtext('GUID') or '').strip()
            if not name or len(name) > 80 or not guid or len(guid) > 128:
                raise ValueError('A unit is missing a valid name/GUID.')
            precision = int((node.findtext('DECIMALPLACES') or '0').strip())
            if not 0 <= precision <= 6: raise ValueError(f'Unsupported precision for {name}.')
            if (node.findtext('ISSIMPLEUNIT') or '').strip() != 'Yes':
                raise ValueError(f'Compound unit {name} requires explicit conversion mapping.')
            unit = {'symbol': name, 'source_guid': guid,
                    'formal_name': (node.findtext('ORIGINALNAME') or name).strip(),
                    'decimal_places': precision, 'source_alter_id': int((node.findtext('ALTERID') or '0').strip())}
            records += 1
            old = units.get(guid)
            if old and old != unit: raise ValueError(f'Conflicting repeated unit definition for {name}.')
            units[guid] = unit
            block = None
    if block is not None: raise ValueError('Incomplete unit definition.')
    if not units: raise ValueError('No complete unit definitions were found.')
    names = [u['symbol'].casefold() for u in units.values()]
    if len(names) != len(set(names)): raise ValueError('Multiple GUIDs use the same unit symbol.')
    return records, list(units.values())


def load_units(db, definitions, apply=False):
    if apply: db.execute(text('SELECT pg_advisory_xact_lock(250025)'))
    company = db.scalar(select(MasterCompany).where(MasterCompany.source_key == 'CHINNU-NATIVE'))
    if apply and company is None:
        company = MasterCompany(source_key='CHINNU-NATIVE', name='CHINNU Modern Rice Mill & Cattle Feed')
        db.add(company); db.flush()
        audit(db, None, 'units.company_created', company.id)
    added, skipped = [], []
    for definition in definitions:
        existing = db.scalars(select(MasterUnit).where(MasterUnit.company_id == company.id,
            or_(MasterUnit.source_guid == definition['source_guid'], func.lower(MasterUnit.symbol) == definition['symbol'].lower()))).all() if company else []
        if len(existing) > 1: raise ValueError(f"Conflicting existing units for {definition['symbol']}.")
        if existing:
            if existing[0].symbol.casefold() != definition['symbol'].casefold():
                raise ValueError('A source GUID already belongs to a differently named unit.')
            skipped.append(definition['symbol'])
            continue
        added.append(definition['symbol'])
        if apply:
            values = dict(definition)
            # Do not reduce the precision currently supported by live CHINNU kg
            # billing. Preserve the exact Tally definition as source metadata.
            values['decimal_places'] = {'kg':3,'litre':3,'pack':0,'piece':0}.get(values['symbol'], values['decimal_places'])
            row = MasterUnit(company_id=company.id, **values, source_attributes={'tally_unit_definition': definition})
            db.add(row); db.flush()
            audit(db, None, 'units.import', row.id, symbol=row.symbol)
    return {'added' if apply else 'would_add': added, 'existing_unchanged': skipped}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path')
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with open(args.path, encoding='utf-8-sig') as source:
        records, definitions = parse_units(source)
    with SessionLocal.begin() as db:
        result = load_units(db, definitions, args.apply)
    print(json.dumps({'unit_records': records, 'distinct_units': len(definitions), **result}))


if __name__ == '__main__': main()
