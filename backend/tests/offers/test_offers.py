from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.main import app
from app.models import Offer, OfferRedemption, Order, OrderItem, now
from conftest import login
from test_saved_addresses import customer


def make(admin, **changes):
    data={'name':'Rice offer','discount_type':'fixed','value':'20','min_spend':'0',**changes}
    response=admin.post('/api/v1/admin/offers',json=data)
    assert response.status_code==201,response.text
    return response.json()


def basket(**changes):
    return {'items':[{'variant_id':1,'quantity':'2'}],'method':'pickup','latitude':11.341,'longitude':77.7172,**changes}


def order(client, **changes):
    return client.post('/api/v1/orders',json={**basket(),'branch_id':1,'phone':'9876543210',**changes},headers={'Idempotency-Key':str(uuid4())})


def test_automatic_best_discount_snapshot_and_retry_are_backend_owned():
    admin=login('admin@gmail.com');shopper=customer('9876543210')
    first=make(admin)
    make(admin,name='Ten percent',discount_type='percent',value='10')
    quote=shopper.post('/api/v1/checkout/branches',json=basket()).json()
    selected=next(b for b in quote if b['id']==1)
    assert selected['subtotal']=='156.00' and selected['discount']=='20.00' and selected['total']=='136.00'
    assert order(shopper,expected_discount='0').status_code==409
    key=str(uuid4());body={**basket(),'branch_id':1,'phone':'9876543210','expected_discount':'20','discount':'9999'}
    placed=shopper.post('/api/v1/orders',json=body,headers={'Idempotency-Key':key})
    assert placed.status_code==201,placed.text
    assert placed.json()['total']=='136.00'
    again=shopper.post('/api/v1/orders',json=body,headers={'Idempotency-Key':key})
    assert again.json()['id']==placed.json()['id']
    with SessionLocal() as db:
        saved=db.get(Order,placed.json()['id'])
        assert saved.discount==Decimal('20') and saved.offer_name=='Rice offer'
        assert db.scalar(select(func.count()).select_from(OfferRedemption))==1
        assert db.scalar(select(OrderItem.line_total).where(OrderItem.order_id==saved.id))==Decimal('156')
    updated={k:v for k,v in first.items() if k not in ('id','uses','saved','state','losing')};updated.update(active=False,value='40')
    assert admin.put(f"/api/v1/admin/offers/{first['id']}",json=updated).status_code==200
    assert shopper.get(f"/api/v1/orders/{placed.json()['id']}").json()['discount']=='20.00'


def test_voucher_rules_dates_scopes_customer_limits_and_permissions():
    admin=login('admin@gmail.com');shopper=customer('9876543210')
    offer=make(admin,code='rice10',discount_type='percent',value='10',max_discount='10',min_spend='100',branch_ids=[1],product_ids=[1],per_customer_limit=1)
    assert offer['code']=='RICE10'
    placed=order(shopper,voucher_code='rice10',expected_discount='10')
    assert placed.status_code==201,placed.text
    assert placed.json()['total']=='146.00'
    assert order(shopper,voucher_code='RICE10').status_code==422
    assert order(shopper,voucher_code='MISSING').status_code==422
    assert order(shopper,voucher_code='RICE10',branch_id=2).status_code==422
    assert login('manager@gmail.com').get('/api/v1/admin/offers').status_code==403
    assert shopper.post('/api/v1/admin/offers',json={'name':'Bad','discount_type':'fixed','value':1}).status_code==403
    bad=admin.post('/api/v1/admin/offers',json={'name':'Free','discount_type':'percent','value':100})
    assert bad.status_code==422
    make(admin,name='Expired',code='EXPIRED',ends_at=(now()-timedelta(days=1)).isoformat())
    assert order(shopper,voucher_code='EXPIRED').status_code==422
    make(admin,name='Future',starts_at=(now()+timedelta(days=1)).isoformat(),value='99')
    assert order(shopper,expected_discount='0').status_code==201


def test_total_quota_is_atomic_for_concurrent_customers():
    admin=login('admin@gmail.com');make(admin,code='LASTONE',value='5',total_limit=1)
    clients=[customer('9876543210'),customer('9876543211')]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses=list(pool.map(lambda c:order(c,voucher_code='LASTONE'),clients))
    assert sorted(r.status_code for r in responses)==[201,422]
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(OfferRedemption))==1


def test_discount_cap_positive_total_and_product_eligibility():
    admin=login('admin@gmail.com');shopper=customer('9876543210')
    make(admin,code='BIGSAVE',value='999')
    placed=order(shopper,voucher_code='BIGSAVE')
    assert placed.status_code==201,placed.text
    assert placed.json()['total']=='0.01'
    make(admin,code='NUTS',product_ids=[3],value='5')
    assert order(shopper,voucher_code='NUTS').status_code==422
    guest=TestClient(app)
    quote=guest.post('/api/v1/checkout/branches',json=basket(voucher_code='NUTS'))
    assert quote.status_code==200 and quote.json()[0]['offer_message']


def test_manual_delivery_charge_keeps_the_saved_offer_discount():
    admin=login('admin@gmail.com');shopper=customer('9876543210')
    make(admin)
    placed=order(shopper,method='delivery',latitude=0,longitude=0)
    assert placed.status_code==201,placed.text
    ident=placed.json()['id']
    reviewed=admin.post(f'/api/v1/orders/{ident}/transition',json={'action':'approve_coverage','delivery_charge':'60','estimated_delivery_days':2},headers={'Idempotency-Key':str(uuid4())})
    assert reviewed.status_code==200,reviewed.text
    detail=shopper.get(f'/api/v1/orders/{ident}').json()
    assert detail['discount']=='20.00' and detail['total']=='196.00'
