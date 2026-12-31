from decimal import Decimal
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import CustomerCart
from test_saved_addresses import customer
from conftest import login

def test_saved_cart_private_validated_and_versioned():
    first=customer('9876543210');second=customer('9876543211')
    assert first.get('/api/v1/cart').json()=={'items':[],'version':0}
    body={'items':[{'variant_id':1,'quantity':'2'}],'version':0}
    saved=first.put('/api/v1/cart',json=body)
    assert saved.status_code==200,saved.text
    assert saved.json()['version']==1
    assert second.get('/api/v1/cart').json()['items']==[]
    assert first.put('/api/v1/cart',json=body).status_code==409
    assert first.put('/api/v1/cart',json={'items':[{'variant_id':1,'quantity':'.5'}],'version':1}).status_code==422
    assert len(first.get('/api/v1/cart').json()['items'])==1
    assert login('admin@gmail.com').get('/api/v1/cart').status_code==403

def test_guest_merge_does_not_double_count_and_checkout_clears():
    client=customer('9876543210')
    client.put('/api/v1/cart',json={'version':0,'items':[{'variant_id':1,'quantity':'2'}]})
    body={'items':[{'variant_id':1,'quantity':'3'}]}
    merged=client.post('/api/v1/cart/merge',json=body,headers={'Idempotency-Key':'guest-merge'})
    assert merged.status_code==200,merged.text
    assert Decimal(merged.json()['items'][0]['quantity'])==3
    repeated=client.post('/api/v1/cart/merge',json=body,headers={'Idempotency-Key':'guest-merge'})
    assert repeated.json()==merged.json()
    order={'items':[{'variant_id':1,'quantity':'3'}],'method':'pickup','branch_id':1,'latitude':11.341,'longitude':77.7172,'address':'','phone':'9876543210'}
    placed=client.post('/api/v1/orders',json=order,headers={'Idempotency-Key':'saved-cart-checkout'})
    assert placed.status_code==201,placed.text
    assert client.get('/api/v1/cart').json()['items']==[]
    with SessionLocal() as db:assert db.scalar(select(CustomerCart)) is not None
