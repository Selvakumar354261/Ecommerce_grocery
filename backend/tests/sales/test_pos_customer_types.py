from decimal import Decimal
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import Sale, SaleItem, Stock, Variant
from conftest import login
from test_product_prices import body


def setup_item():
    admin=login('admin@gmail.com')
    created=admin.post('/api/v1/admin/products',json=body())
    assert created.status_code==200,created.text
    item=next(p for p in admin.get('/api/v1/admin/products').json() if p['id']==created.json()['id'])['variants'][0]
    with SessionLocal.begin() as db:
        db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==item['id'])).on_hand=20
    return item['id']


def prepare(client,kind):
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'BUYER','customer_type':kind})
    assert response.status_code==200,response.text
    return response.json()


def test_customer_type_controls_scan_quote_sale_and_preserves_receipt():
    ident=setup_item();client=login('cashier@gmail.com')
    wholesale=prepare(client,'wholesaler')
    assert wholesale['customer_type']=='wholesaler'
    assert client.get('/api/v1/pos-customers/lookup',params={'mobile':wholesale['mobile']}).json()['customer_type']=='wholesaler'
    prices=client.get('/api/v1/pos/prices',params={'branch_id':1,'customer_id':wholesale['customer_id']})
    assert prices.status_code==200,prices.text
    assert Decimal(next(p for p in prices.json()['prices'] if p['variant_id']==ident)['price'])==90
    with SessionLocal() as db:sku=db.get(Variant,ident).sku
    scanned=client.get('/api/v1/pos/scan',params={'branch_id':1,'customer_id':wholesale['customer_id'],'code':sku})
    assert scanned.status_code==200 and Decimal(scanned.json()['price'])==90
    sale_body={'branch_id':1,'customer_id':wholesale['customer_id'],'customer_mobile':wholesale['mobile'],'customer_type':'wholesaler','items':[{'variant_id':ident,'quantity':2}],'payment_method':'upi','expected_subtotal':'180'}
    response=client.post('/api/v1/sales',json=sale_body,headers={'Idempotency-Key':'wholesale-sale'})
    assert response.status_code==201,response.text
    assert Decimal(response.json()['total'])==180
    retail=prepare(client,'retailer')
    assert retail['customer_id']==wholesale['customer_id']
    stale=client.post('/api/v1/sales',json=sale_body,headers={'Idempotency-Key':'stale-type'})
    assert stale.status_code==409
    sale_body.update(customer_type='retailer',expected_subtotal='200')
    sold=client.post('/api/v1/sales',json=sale_body,headers={'Idempotency-Key':'retail-sale'})
    assert sold.status_code==201 and Decimal(sold.json()['total'])==200
    with SessionLocal() as db:
        original=db.get(Sale,response.json()['id'])
        assert original.customer_type=='wholesaler' and original.total==180
        assert db.scalar(select(SaleItem).where(SaleItem.sale_id==original.id)).price==90


def test_missing_wholesale_price_blocks_scan_and_sale_without_stock_change():
    client=login('cashier@gmail.com');customer=prepare(client,'wholesaler')
    with SessionLocal.begin() as db:
        db.get(Variant,1).wholesale_price=None
        before=db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==1)).on_hand
    response=client.get('/api/v1/pos/scan',params={'branch_id':1,'customer_id':customer['customer_id'],'code':'RICE-1KG'})
    assert response.status_code==409 and 'Wholesale selling price' in response.json()['detail']
    response=client.post('/api/v1/sales',json={'branch_id':1,'customer_mobile':customer['mobile'],'items':[{'variant_id':1,'quantity':1}],'payment_method':'upi'},headers={'Idempotency-Key':'missing-wholesale'})
    assert response.status_code==409
    with SessionLocal() as db:assert db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==1)).on_hand==before


def test_customer_type_validation_and_price_scope():
    client=login('cashier@gmail.com');customer=prepare(client,'retailer')
    assert client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':customer['mobile'],'customer_type':'discount'}).status_code==422
    assert client.get('/api/v1/pos/prices',params={'branch_id':2,'customer_id':customer['customer_id']}).status_code==403
