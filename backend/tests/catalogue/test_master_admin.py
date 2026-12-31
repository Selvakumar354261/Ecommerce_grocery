from decimal import Decimal

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models.master_models import MasterLedger, MasterStockItem
from app.models import Audit, POSCustomer, Stock, Supplier, User
from conftest import login as session_login


def login(email='admin@gmail.com'):
    return session_login(email)


ROOT = '/api/v1/admin/masters/'


def create(client, kind, **fields):
    response = client.post(ROOT+kind, json=fields)
    assert response.status_code == 201, response.text
    return response.json()


def test_complete_master_forms_and_explicit_native_links():
    client = login()
    with SessionLocal() as db:
        before = db.scalar(select(func.sum(Stock.on_hand)))
        accounts = db.scalar(select(func.count()).select_from(User))
        supplier = Supplier(name='Native supplier', phone=''); db.add(supplier)
        customer = POSCustomer(name='NATIVE CUSTOMER', mobile='9876543219', public_code='CUS-TEST')
        db.add(customer); db.commit(); supplier_id, customer_id = supplier.id, customer.id
    company = create(client, 'companies', name='CHINNU', financial_year_start='2023-04-01', financial_year_end='2024-03-31')
    cid = company['id']
    bag = create(client, 'units', company_id=cid, symbol='bag', decimal_places=2)
    kg = create(client, 'units', company_id=cid, symbol='kg', decimal_places=3)
    group = create(client, 'stock-groups', company_id=cid, name='Rice')
    account_group = create(client, 'ledger-groups', company_id=cid, name='Trade parties')
    location = create(client, 'locations', company_id=cid, name='Main godown', branch_id=1)
    item = create(client, 'stock-items', company_id=cid, name='Rice bag', group_id=group['id'],
        base_unit_id=bag['id'], alternate_unit_id=kg['id'], conversion_numerator='26',
        conversion_denominator='1', variant_id=1, aliases=['Ponni'])
    assert item['source_guid'].startswith('CHINNU-')
    assert item['conversion_numerator'] == '26'
    create(client, 'tax-details', stock_item_id=item['id'], effective_from='2023-04-01', hsn_code='1006', source_attributes={'classification':'reference only'})
    create(client, 'opening-stock', stock_item_id=item['id'], location_id=location['id'],
           as_of='2023-04-01', quantity='-2.5', value='-100', source_quantity='-2.5 bag')
    ledger = create(client, 'ledgers', company_id=cid, name='Party', group_id=account_group['id'],
        customer_id=customer_id, supplier_id=supplier_id, credit_limit='5000', credit_days=30, bill_wise=True)
    create(client, 'opening-balances', ledger_id=ledger['id'], as_of='2023-04-01', amount='-500')
    create(client, 'voucher-types', company_id=cid, name='Retail sales', parent_name='Sales')
    changed = client.put(ROOT+f"stock-items/{item['id']}", json={'name':'Updated rice bag'})
    assert changed.status_code == 200, changed.text
    assert changed.json()['variant_id'] == 1
    assert changed.json()['source_guid'] == item['source_guid']
    assert client.get(ROOT+'stock-items', params={'company_id':cid,'q':'Updated'}).json()['total'] == 1
    options = client.get(ROOT+'options', params={'company_id':cid}).json()
    assert options['variants']['items'][0]['label']
    with SessionLocal() as db:
        assert db.scalar(select(func.sum(Stock.on_hand))) == before
        assert db.scalar(select(func.count()).select_from(User)) == accounts
        assert db.get(POSCustomer, customer_id).name == 'NATIVE CUSTOMER'
        assert db.scalar(select(MasterStockItem.variant_id)) == 1
        assert db.scalar(select(func.count()).select_from(Audit).where(Audit.action.like('master.%'))) >= 12


def test_master_api_admin_only_and_no_arbitrary_table_access():
    cashier = login('cashier@gmail.com')
    assert cashier.get(ROOT+'schema').status_code == 403
    assert cashier.get(ROOT+'options').status_code == 403
    assert cashier.post(ROOT+'companies', json={'name':'Forbidden'}).status_code == 403
    admin = login()
    assert admin.get(ROOT+'users').status_code == 404
    assert admin.post(ROOT+'users', json={}).status_code == 404
    assert admin.post(ROOT+'companies', json={'name':'X','source_key':'spoofed'}).status_code == 422


def test_reference_company_conversion_and_cycle_validation():
    client = login()
    one = create(client, 'companies', name='One')['id']
    two = create(client, 'companies', name='Two')['id']
    unit = create(client, 'units', company_id=two, symbol='bag')['id']
    assert client.post(ROOT+'stock-items', json={'company_id':one,'name':'Bad','base_unit_id':unit}).status_code == 422
    assert client.post(ROOT+'units', json={'company_id':one,'symbol':'bag','decimal_places':7}).status_code == 422
    assert client.post(ROOT+'stock-items', json={'company_id':one,'name':'Bad','conversion_denominator':'0'}).status_code == 422
    assert client.post(ROOT+'tax-details', json={'effective_from':'2023-01-01'}).status_code == 422
    assert client.post(ROOT+'ledgers', json={'company_id':one,'name':'Bad','credit_limit':'-1'}).status_code == 422
    assert client.post(ROOT+'companies', json={'name':'Bad dates','financial_year_start':'2024-01-01','financial_year_end':'2023-01-01'}).status_code == 422
    parent = create(client, 'stock-groups', company_id=one, name='Parent')['id']
    child = create(client, 'stock-groups', company_id=one, name='Child', parent_id=parent)['id']
    assert client.put(ROOT+f'stock-groups/{parent}', json={'parent_id':child}).status_code == 422
    assert client.put(ROOT+f'stock-groups/{child}', json={'company_id':two}).status_code == 422
    other = create(client, 'locations', company_id=two, name='Other')['id']
    item = create(client, 'stock-items', company_id=one, name='Rice')['id']
    assert client.post(ROOT+'opening-stock', json={'stock_item_id':item,'location_id':other,'as_of':'2023-01-01'}).status_code == 422


def test_linked_party_does_not_need_mobile_and_duplicate_links_are_rejected():
    client = login()
    cid = create(client, 'companies', name='CHINNU')['id']
    supplier = client.post('/api/v1/suppliers', json={'name':'Native supplier'}).json()['id']
    first = create(client, 'ledgers', company_id=cid, name='Supplier ledger', supplier_id=supplier)
    assert first['mobile'] is None
    assert client.post(ROOT+'ledgers', json={'company_id':cid,'name':'Duplicate','supplier_id':supplier}).status_code == 422
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(MasterLedger)) == 1
        assert db.scalar(select(MasterLedger.credit_limit)) is None
