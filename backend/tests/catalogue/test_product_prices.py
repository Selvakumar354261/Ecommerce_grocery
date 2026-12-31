from decimal import Decimal
from sqlalchemy import func,select
from app.core.db import SessionLocal
from app.models import Product,Stock,Variant
from conftest import login


def body():
    return {'name':'Dual price rice','category':'Rice','variants':[{'sku':'DUAL-PRICE-RICE','label':'1 kg pack','unit':'pack','price':'100','wholesale_price':'90','min_qty':'1','step':'1','max_qty':'100'}]}


def test_create_edit_both_prices_private_wholesale_and_immutable_receipt():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    created=admin.post('/api/v1/admin/products',json=body());assert created.status_code==200,created.text
    pid=created.json()['id']
    private=next(p for p in admin.get('/api/v1/admin/products').json() if p['id']==pid)['variants'][0]
    assert Decimal(private['price'])==100 and Decimal(private['wholesale_price'])==90
    ident=private['id']
    with SessionLocal.begin() as db:
        db.scalar(select(Stock).where(Stock.variant_id==ident,Stock.branch_id==1)).on_hand=10
    public=next(p for p in cashier.get('/api/v1/catalogue').json() if p['id']==pid)['variants'][0]
    assert 'wholesale_price' not in public and Decimal(public['price'])==100
    sold=cashier.post('/api/v1/sales',json={'branch_id':1,'items':[{'variant_id':ident,'quantity':'1'}],'payment_method':'upi','customer_mobile':'9876543210','customer_name':'CUSTOMER'},headers={'Idempotency-Key':'retail-dual-prices'})
    assert sold.status_code==201,sold.text
    assert Decimal(sold.json()['total'])==100
    changed=admin.patch(f'/api/v1/admin/variants/{ident}/price',json={'price':'120','wholesale_price':'95'})
    assert changed.status_code==200,changed.text
    with SessionLocal() as db:
        variant=db.get(Variant,ident);assert variant.price==120 and variant.wholesale_price==95
    # Existing sale snapshots and current retail billing do not switch to wholesale.
    receipts=cashier.get('/api/v1/sales',params={'branch_id':1})
    assert receipts.status_code==200,receipts.text
    receipt=next(s for s in receipts.json() if s['id']==sold.json()['id'])
    assert Decimal(receipt['total'])==100 and Decimal(receipt['items'][0]['price'])==100


def test_new_products_require_both_prices_and_reject_invalid_wholesale():
    admin=login('admin@gmail.com')
    invalid=body();invalid['variants'][0].pop('wholesale_price')
    assert admin.post('/api/v1/admin/products',json=invalid).status_code==422
    for price in (None,'0','-1','1.234','NaN'):
        invalid=body();invalid['variants'][0]['wholesale_price']=price
        assert admin.post('/api/v1/admin/products',json=invalid).status_code==422
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(Product).where(Product.name=='Dual price rice'))==0


def test_older_edit_clients_preserve_wholesale_but_new_options_require_it():
    admin=login('admin@gmail.com');created=admin.post('/api/v1/admin/products',json=body()).json();pid=created['id']
    with SessionLocal() as db:ident=db.scalar(select(Variant.id).where(Variant.product_id==pid))
    payload=body();payload['variants'][0]['id']=ident;payload['variants'][0].pop('wholesale_price');payload['name']='Renamed rice'
    assert admin.put(f'/api/v1/admin/products/{pid}',json=payload).status_code==200
    with SessionLocal() as db:assert db.get(Variant,ident).wholesale_price==90
    added={**body()['variants'][0],'sku':'DUAL-SECOND'};added.pop('wholesale_price');payload['variants'].append(added)
    assert admin.put(f'/api/v1/admin/products/{pid}',json=payload).status_code==422
    assert admin.patch(f'/api/v1/admin/variants/{ident}/price',json={'price':'105'}).status_code==200
    with SessionLocal() as db:assert db.get(Variant,ident).wholesale_price==90
    assert admin.patch(f'/api/v1/admin/variants/{ident}/price',json={'price':'105','wholesale_price':None}).status_code==422
    manager=login('manager@gmail.com')
    assert manager.patch(f'/api/v1/admin/variants/{ident}/price',json={'price':'110','wholesale_price':'95'}).status_code==403


def test_existing_unset_wholesale_is_not_fabricated():
    with SessionLocal() as db:assert db.get(Variant,1).wholesale_price is None
