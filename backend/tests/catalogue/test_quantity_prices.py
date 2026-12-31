from decimal import Decimal
from uuid import uuid4
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import Stock,SaleItem,Variant
from conftest import login
from test_referral_rewards import prepare,sale,BUYER


def product(client,**changes):
    option={'sku':'TIER-RICE','label':'Bag','unit':'pack','price':'300','wholesale_price':'270','min_qty':'1','step':'1','max_qty':'100',
      'retail_price_slabs':[{'from_qty':'5','price':'280'},{'from_qty':'10','price':'250'}],
      'wholesale_price_slabs':[{'from_qty':'3','price':'260'},{'from_qty':'10','price':'230'}],**changes}
    return client.post('/api/v1/admin/products',json={'name':'Tier rice','category':'Rice','variants':[option]})


def setup():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    response=product(admin);assert response.status_code==200,response.text
    pid=response.json()['id']
    with SessionLocal.begin() as db:
        variant=db.scalar(select(Variant).where(Variant.product_id==pid));vid=variant.id
        db.scalar(select(Stock).where(Stock.variant_id==vid,Stock.branch_id==1)).on_hand=100
    customer=prepare(cashier)
    return admin,cashier,pid,vid,customer


def test_public_retail_quote_thresholds_and_private_wholesale_rules():
    admin,cashier,pid,vid,customer=setup()
    for qty,price in [(1,300),(4,300),(5,280),(9,280),(10,250),(11,250)]:
        response=admin.post('/api/v1/catalogue/quote',json={'items':[{'variant_id':vid,'quantity':qty}]})
        assert response.status_code==200,response.text
        assert Decimal(response.json()['items'][0]['price'])==price
        assert Decimal(response.json()['subtotal'])==qty*price
    public=next(p for p in admin.get('/api/v1/catalogue').json() if p['id']==pid)['variants'][0]
    assert 'wholesale_price_slabs' not in public and 'wholesale_price' not in public
    assert len(public['retail_price_slabs'])==2


def test_pos_wholesale_quotes_sale_snapshot_and_price_change_protection():
    admin,cashier,pid,vid,customer=setup()
    customer=prepare(cashier,customer_type='wholesaler')
    body={'branch_id':1,'customer_mobile':BUYER,'customer_id':customer['customer_id'],'items':[{'variant_id':vid,'quantity':10}],'payment_method':'upi','expected_subtotal':'2300'}
    quote=cashier.post('/api/v1/pos/rewards/quote',json=body)
    assert quote.status_code==200 and Decimal(quote.json()['subtotal'])==2300,quote.text
    response=cashier.post('/api/v1/sales',json=body,headers={'Idempotency-Key':str(uuid4())})
    assert response.status_code==201,response.text
    with SessionLocal() as db:
        item=db.scalar(select(SaleItem).where(SaleItem.sale_id==response.json()['id']))
        assert item.price==230 and item.line_total==2300
    data=next(p for p in admin.get('/api/v1/admin/products').json() if p['id']==pid)
    data['variants'][0]['wholesale_price_slabs']=[{'from_qty':'10','price':'220'}]
    assert admin.put(f'/api/v1/admin/products/{pid}',json=data).status_code==200
    assert cashier.post('/api/v1/sales',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==409
    with SessionLocal() as db:assert db.scalar(select(SaleItem.price).where(SaleItem.sale_id==response.json()['id']))==230


def test_invalid_thresholds_prices_precision_and_staff_permissions():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    for rows in ([{'from_qty':5,'price':0}],[{'from_qty':5,'price':280},{'from_qty':5,'price':260}],
      [{'from_qty':10,'price':250},{'from_qty':5,'price':280}],[{'from_qty':101,'price':280}],[{'from_qty':'1.5','price':280}]):
        result=product(admin,retail_price_slabs=rows)
        assert result.status_code==422,result.text
    assert product(cashier).status_code==403


def test_fractional_units_and_no_slabs_keep_default_prices():
    admin=login('admin@gmail.com')
    result=product(admin,unit='kg',min_qty='0.25',step='0.25',retail_price_slabs=[{'from_qty':'2.5','price':'280'}])
    assert result.status_code==200,result.text
    with SessionLocal() as db:vid=db.scalar(select(Variant.id).where(Variant.product_id==result.json()['id']))
    response=admin.post('/api/v1/catalogue/quote',json={'items':[{'variant_id':vid,'quantity':'2.5'}]})
    assert response.status_code==200 and Decimal(response.json()['subtotal'])==700,response.text


def test_edit_can_remove_slabs_and_omitted_rules_are_preserved():
    admin,cashier,pid,vid,customer=setup()
    data=next(p for p in admin.get('/api/v1/admin/products').json() if p['id']==pid)
    data['variants'][0].pop('retail_price_slabs')
    data['variants'][0].pop('wholesale_price_slabs')
    assert admin.put(f'/api/v1/admin/products/{pid}',json=data).status_code==200
    q=admin.post('/api/v1/catalogue/quote',json={'items':[{'variant_id':vid,'quantity':5}]}).json()
    assert Decimal(q['subtotal'])==1400
    data['variants'][0]['retail_price_slabs']=[]
    assert admin.put(f'/api/v1/admin/products/{pid}',json=data).status_code==200
    q=admin.post('/api/v1/catalogue/quote',json={'items':[{'variant_id':vid,'quantity':5}]}).json()
    assert Decimal(q['subtotal'])==1500


def test_online_branch_quote_and_order_use_retail_tier():
    from test_saved_addresses import customer as online_customer
    admin,cashier,pid,vid,customer=setup()
    online=online_customer('9876543210')
    body={'items':[{'variant_id':vid,'quantity':5}],'method':'pickup','latitude':11.34,'longitude':77.72}
    quote=online.post('/api/v1/checkout/branches',json=body)
    assert quote.status_code==200,quote.text
    branch=next(b for b in quote.json() if b['id']==1)
    assert Decimal(branch['subtotal'])==1400
    response=online.post('/api/v1/orders',json={**body,'branch_id':1,'phone':'9876543210','expected_subtotal':'1400'},headers={'Idempotency-Key':str(uuid4())})
    assert response.status_code==201,response.text
