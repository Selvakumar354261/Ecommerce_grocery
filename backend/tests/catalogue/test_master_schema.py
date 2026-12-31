from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import inspect, select
from sqlalchemy.exc import IntegrityError

from app.core.db import Base, SessionLocal, engine
from app.models.master_models import MasterCompany, MasterLedger, MasterOpeningStock, MasterStockItem, MasterUnit
from app.models import Stock, Variant


def test_master_migration_matches_registered_tables():
    inspector = inspect(engine)
    for name, table in Base.metadata.tables.items():
        if name.startswith('master_'):
            actual = {column['name']: column for column in inspector.get_columns(name)}
            assert set(actual) == set(table.columns.keys())
            for column in table.columns:
                assert actual[column.name]['nullable'] == column.nullable


def test_optional_master_links_leave_existing_inventory_unchanged():
    with SessionLocal() as db:
        before = [(s.id, s.on_hand, s.reserved) for s in db.scalars(select(Stock).order_by(Stock.id))]
        company = MasterCompany(source_key='test-company', name='Legacy company')
        db.add(company); db.flush()
        bag = MasterUnit(company_id=company.id, source_guid='bag', symbol='bag', decimal_places=2)
        kg = MasterUnit(company_id=company.id, source_guid='kg', symbol='kg', decimal_places=3)
        db.add_all([bag, kg]); db.flush()
        item = MasterStockItem(company_id=company.id, source_guid='item', name='Rice bag',
            base_unit_id=bag.id, alternate_unit_id=kg.id, conversion_numerator=26,
            conversion_denominator=1, variant_id=db.scalar(select(Variant.id).limit(1)))
        party = MasterLedger(company_id=company.id, source_guid='party', name='Legacy party', mobile=None)
        db.add_all([item, party]); db.flush()
        db.add(MasterOpeningStock(stock_item_id=item.id, as_of=date(2023, 4, 1), quantity=Decimal('-2.5'), value=Decimal('-100')))
        db.flush()
        assert before == [(s.id, s.on_hand, s.reserved) for s in db.scalars(select(Stock).order_by(Stock.id))]
        db.rollback()


def test_guid_company_scope_and_invalid_conversion():
    with SessionLocal() as db:
        first = MasterCompany(source_key='first', name='First')
        second = MasterCompany(source_key='second', name='Second')
        db.add_all([first, second]); db.flush()
        db.add_all([MasterUnit(company_id=c.id, source_guid='same', symbol='bag') for c in (first, second)])
        db.flush()
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(MasterUnit(company_id=first.id, source_guid='same', symbol='other'))
            db.flush()
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(MasterStockItem(company_id=first.id, source_guid='bad', name='Bad', conversion_denominator=0))
            db.flush()
        db.rollback()


def test_duplicate_unlocated_opening_stock_is_rejected():
    with SessionLocal() as db:
        company = MasterCompany(source_key='first', name='First'); db.add(company); db.flush()
        item = MasterStockItem(company_id=company.id, source_guid='item', name='Rice'); db.add(item); db.flush()
        db.add(MasterOpeningStock(stock_item_id=item.id, as_of=date(2023, 4, 1))); db.flush()
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(MasterOpeningStock(stock_item_id=item.id, as_of=date(2023, 4, 1))); db.flush()
        db.rollback()
