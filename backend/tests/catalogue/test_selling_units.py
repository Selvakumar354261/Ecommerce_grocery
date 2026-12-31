from decimal import Decimal
from sqlalchemy import select

from app.core.db import SessionLocal
from app.importers.import_units import load_units
from app.models import Stock, Variant
from conftest import login
from test_saved_addresses import customer


def setup_units():
    symbols=['bag','bndl','bot','Box','can','dy','grm','hr','kg','liter','milliliter','Min','nos','pkt','Point','Tin']
    with SessionLocal.begin() as db:
        load_units(db,[{'symbol':name,'formal_name':name,'source_guid':'UNIT-'+name,
                       'source_alter_id':1,'decimal_places':0 if name=='bot' else 2} for name in symbols],apply=True)
    return symbols


def option(symbol, **kwargs):
    return {'sku':'SELL-'+symbol,'label':symbol,'unit':symbol,'price':'100','wholesale_price':'90',
            'min_qty':'1','step':'1','max_qty':'100',**kwargs}


def test_all_imported_units_are_usable_in_product_forms_and_unknown_units_fail():
    symbols=setup_units();admin=login('admin@gmail.com')
    definitions=admin.get('/api/v1/units').json()
    assert len(definitions)==12
    assert not {'pack','piece','litre','dy','hr','Min','Point'} & {u['symbol'] for u in definitions}
    assert set(symbols)-{'dy','hr','Min','Point'} == {u['symbol'] for u in definitions}
    body={'name':'All units','category':'Test','variants':[option(s) for s in symbols]}
    response=admin.post('/api/v1/admin/products',json=body)
    assert response.status_code==200,response.text
    with SessionLocal() as db:
        assert len(db.scalars(select(Variant).where(Variant.product_id==response.json()['id'])).all())==16
    body['variants']=[option('unregistered')]
    assert admin.post('/api/v1/admin/products',json=body).status_code==422
    body['variants']=[option('bot',min_qty='0.5',step='0.5')]
    assert admin.post('/api/v1/admin/products',json=body).status_code==422
    body['variants']=[option('bag',min_qty='0.001',step='0.001')]
    assert admin.post('/api/v1/admin/products',json=body).status_code==422


def test_fractional_bag_works_for_scan_pos_purchasing_and_online_order():
    setup_units();admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    body={'name':'Rice bag','category':'Rice','variants':[option('bag',min_qty='0.25',step='0.25',details={'hsn_code':'1006'})]}
    product=admin.post('/api/v1/admin/products',json=body)
    assert product.status_code==200,product.text
    with SessionLocal.begin() as db:
        variant=db.scalar(select(Variant).where(Variant.product_id==product.json()['id']))
        ident=variant.id
        stock=db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==ident))
        stock.on_hand=Decimal('10')
    prepared=cashier.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'BUYER'})
    assert prepared.status_code==200,prepared.text
    scan=cashier.get('/api/v1/pos/scan',params={'branch_id':1,'code':'SELL-bag','customer_id':prepared.json()['customer_id']})
    assert scan.status_code==200,scan.text
    assert scan.json()['unit']=='bag' and scan.json()['requires_quantity'] is True
    sale=cashier.post('/api/v1/sales',json={'branch_id':1,'items':[{'variant_id':ident,'quantity':'1.25'}],
        'payment_method':'upi','customer_mobile':'9876543210','customer_name':'CUSTOMER'},headers={'Idempotency-Key':'bag-pos'})
    assert sale.status_code==201,sale.text
    assert sale.json()['total']=='125.00'
    invalid=admin.post('/api/v1/inventory/change',json={'branch_id':1,'variant_id':ident,'quantity':'0.001','kind':'receive','reason':'Invalid precision'},headers={'Idempotency-Key':'bad-bag-stock'})
    assert invalid.status_code==422,invalid.text
    supplier=admin.post('/api/v1/suppliers',json={'name':'Rice supplier'}).json()['id']
    purchase=admin.post('/api/v1/purchases',json={'branch_id':1,'supplier_id':supplier,'variant_id':ident,'quantity':'2.50','unit_cost':'80'},headers={'Idempotency-Key':'bag-purchase'})
    assert purchase.status_code==200,purchase.text
    receive=admin.post(f"/api/v1/purchases/{purchase.json()['id']}/receive",json={'quantity':'1.25','unit_cost':'80'},headers={'Idempotency-Key':'bag-receive'})
    assert receive.status_code==200,receive.text
    shopper=customer('9876543210')
    order=shopper.post('/api/v1/orders',json={'branch_id':1,'method':'pickup','phone':'9876543210',
        'latitude':11.341,'longitude':77.7172,'items':[{'variant_id':ident,'quantity':'1.25'}]},headers={'Idempotency-Key':'bag-online'})
    assert order.status_code==201,order.text
    transfer=admin.post('/api/v1/transfers',json={'source_id':1,'target_id':2,'variant_id':ident,'quantity':'1.25'},headers={'Idempotency-Key':'bag-transfer'})
    assert transfer.status_code==200,transfer.text
    received=admin.post(f"/api/v1/transfers/{transfer.json()['id']}/receive",json={'quantity':'1.25'},headers={'Idempotency-Key':'bag-transfer-receive'})
    assert received.status_code==200,received.text
    counted=admin.post('/api/v1/stock-counts',json={'branch_id':1,'variant_id':ident,'counted_quantity':'8.75','reason':'Physical count'},headers={'Idempotency-Key':'bag-count'})
    assert counted.status_code==200,counted.text
    with SessionLocal() as db:
        stock=db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==ident))
        assert stock.on_hand==Decimal('8.75') and stock.reserved==Decimal('1.25')
