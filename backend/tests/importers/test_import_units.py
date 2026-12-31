from io import StringIO
import pytest
from sqlalchemy import func, select
from app.importers.import_units import load_units, parse_units
from app.core.db import SessionLocal
from app.models.master_models import MasterCompany, MasterUnit


XML='<ENVELOPE>\n<UNIT NAME="kg"><GUID>one</GUID><ORIGINALNAME>Kilograms</ORIGINALNAME><DECIMALPLACES>2</DECIMALPLACES><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT></UNIT>\n</ENVELOPE>'


def test_unit_only_import_is_deduplicated_idempotent_and_dry_by_default():
    records, units = parse_units(StringIO(XML.replace('</ENVELOPE>', XML.splitlines()[1]+'\n</ENVELOPE>')))
    assert records == 2 and len(units) == 1
    with SessionLocal.begin() as db:
        assert load_units(db, units)['would_add'] == ['kg']
        assert db.scalar(select(func.count()).select_from(MasterCompany)) == 0
        assert load_units(db, units, apply=True)['added'] == ['kg']
        assert load_units(db, units, apply=True)['existing_unchanged'] == ['kg']
        saved = db.scalar(select(MasterUnit))
        assert saved.decimal_places == 3
        assert saved.source_attributes['tally_unit_definition']['decimal_places'] == 2


def test_bad_or_conflicting_units_are_rejected_before_writes():
    with pytest.raises(ValueError): parse_units(StringIO('<!DOCTYPE foo>\n'+XML))
    with pytest.raises(ValueError): parse_units(StringIO(XML.replace('>2<','>7<')))
    with pytest.raises(ValueError): parse_units(StringIO(XML.replace('</ENVELOPE>', XML.splitlines()[1].replace('Kilograms','Other')+'\n</ENVELOPE>')))
