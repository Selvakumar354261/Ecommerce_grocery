"""Switching online orders on or off, and sending an order out without the delivery app."""
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import Branch, Order, Stock, User
from conftest import login
from test_saved_addresses import customer


def place(shopper,key,method='delivery'):
    return shopper.post('/api/v1/orders',json={'branch_id':1,'method':method,'phone':'9876543210','address':'12 Mill Road',
        'latitude':11.341,'longitude':77.7172,'items':[{'variant_id':1,'quantity':'2'}]},headers={'Idempotency-Key':key})


def test_branch_can_be_paused_and_opened_again():
    admin=login();manager=login('manager@gmail.com');shopper=customer('9876543210')
    first=next(b for b in admin.get('/api/v1/online/branches').json() if b['id']==1)
    assert first['accepting_orders'] and first['products']>0 and set(first)=={'id','name','accepting_orders','products','delivery_people'}
    own=manager.get('/api/v1/online/branches').json();assert [b['id'] for b in own]==[1]
    assert manager.put('/api/v1/online/branches/1',json={'accepting_orders':False}).status_code==403
    assert login('cashier@gmail.com').get('/api/v1/online/branches').status_code==403
    with SessionLocal() as db:before=(db.get(Branch,1).delivery_fee,db.get(Branch,1).delivery_slabs)
    assert admin.put('/api/v1/online/branches/1',json={'accepting_orders':False}).json()['accepting_orders'] is False
    assert place(shopper,'paused').status_code==409
    admin.put('/api/v1/online/branches/1',json={'accepting_orders':True});assert place(shopper,'open').status_code==201
    with SessionLocal() as db:assert (db.get(Branch,1).delivery_fee,db.get(Branch,1).delivery_slabs)==before


def test_products_without_stock_are_not_counted():
    admin=login()
    with SessionLocal.begin() as db:
        for stock in db.scalars(select(Stock).where(Stock.branch_id==1)):stock.on_hand=stock.reserved=stock.damaged=0
    assert next(b for b in admin.get('/api/v1/online/branches').json() if b['id']==1)['products']==0


def test_manager_can_send_out_and_finish_a_delivery_without_the_app():
    manager=login('manager@gmail.com');order=place(customer('9876543210'),'by-hand').json()['id']
    with SessionLocal.begin() as db:
        driver=User(name='MANI',email='mani@chinnu.local',role='delivery',branch_id=1,active=True);db.add(driver);db.flush();driver=driver.id
        stock=lambda s:s.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==1));before=stock(db).on_hand
    step=lambda action:manager.post(f'/api/v1/orders/{order}/transition',json={'action':action},headers={'Idempotency-Key':f'{order}-{action}'})
    for action in ('confirm','prepare','ready'):assert step(action).status_code==200,action
    assert manager.post(f'/api/v1/orders/{order}/assign-delivery',json={'delivery_user_id':driver}).status_code==200
    assert step('dispatch').status_code==200
    with SessionLocal() as db:assert before-stock(db).on_hand==2
    assert step('deliver').status_code==409
    total=manager.get(f'/api/v1/orders/{order}').json()['total']
    assert manager.post(f'/api/v1/orders/{order}/payment',json={'payment_method':'upi','expected_total':total}).status_code==200
    assert manager.post(f'/api/v1/orders/{order}/transition',json={'action':'deliver'},headers={'Idempotency-Key':'done'}).status_code==200
    report=manager.get('/api/v1/delivery/operations').json()
    assert next(p for p in report['drivers'] if p['id']==driver)['completed']==1
    with SessionLocal() as db:assert db.get(Order,order).status=='completed'
