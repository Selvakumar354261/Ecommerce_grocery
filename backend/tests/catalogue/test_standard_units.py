"""A new installation can take products straight away."""
from importlib import util
from pathlib import Path

from sqlalchemy import select, text

from app.core.db import SessionLocal, engine
from app.models.master_models import MasterUnit
from conftest import login
from test_selling_units import option, setup_units


def add_units():
    spec=util.spec_from_file_location('standard_units',next(Path(__file__).parents[2].glob('migrations/versions/0044_*.py')))
    module=util.module_from_spec(spec);spec.loader.exec_module(module)
    with engine.begin() as connection:module.add_units(connection)


def test_an_empty_shop_gets_every_unit_and_existing_ones_stay():
    admin=login();body={'name':'Rice bag','category':'Rice','variants':[option('bag')]}
    refused=admin.post('/api/v1/admin/products',json=body);assert refused.status_code==422 and '"bag" is not set up' in refused.json()['detail']
    add_units();add_units()
    assert len(admin.get('/api/v1/units').json())==12 and admin.post('/api/v1/admin/products',json=body).status_code==200


def test_units_from_tally_are_not_touched():
    setup_units()
    with SessionLocal.begin() as db:db.execute(text("UPDATE master_units SET formal_name='Tine' WHERE symbol='Tin'"));db.execute(text("DELETE FROM master_units WHERE symbol='Box'"))
    add_units()
    with SessionLocal() as db:units={u.symbol:u.formal_name for u in db.scalars(select(MasterUnit))}
    assert len(units)==16 and units['Tin']=='Tine' and units['Box']=='Box'
