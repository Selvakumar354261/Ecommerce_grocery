"""From the vehicle charges an admin enters to what the customer pays."""
from decimal import Decimal

from app.core.db import SessionLocal
from app.models import Branch
from conftest import login
from test_delivery_slabs import branch_data
from test_online_orders import place
from test_saved_addresses import customer

TYPES='/api/v1/admin/vehicle-types'


def vehicle(admin,name,*slabs,**more):
    r=admin.post(TYPES,json={'name':name,'delivery_slabs':[{'up_to_km':str(k),'fee':str(f)} for k,f in slabs],**more});assert r.status_code==201,r.text
    return r.json()['id']


def quote(shopper,latitude=11.341):
    r=shopper.post('/api/v1/checkout/branches',json={'items':[{'variant_id':1,'quantity':'2'}],'method':'delivery','latitude':latitude,'longitude':77.7172})
    return next(b for b in r.json() if b['id']==1)


def accept(staff,order,key='accept',**more):
    return staff.post(f'/api/v1/orders/{order}/transition',json={'action':'confirm',**more},headers={'Idempotency-Key':key})


def step(staff,order,action):
    assert staff.post(f'/api/v1/orders/{order}/transition',json={'action':action},headers={'Idempotency-Key':action}).status_code==200


def test_branch_picks_the_vehicle_and_that_sets_the_charge(monkeypatch):
    admin=login();manager=login('manager@gmail.com');shopper=customer('9876543210')
    bike=vehicle(admin,'2 wheeler',(5,40),(10,70));van=vehicle(admin,'4 wheeler',(20,200));off=vehicle(admin,'Old truck',(20,1),active=False)
    assert admin.put('/api/v1/admin/branches/1',json=branch_data()).status_code==200
    monkeypatch.setattr('app.core.services.distance',lambda *a:7.0)
    q=quote(shopper);goods=Decimal(q['subtotal'])-Decimal(q['discount'])
    assert q['delivery_fee_pending'] and (q['delivery_fee_from'],q['delivery_fee_to'])==('70.00','200.00') and Decimal(q['total'])==goods
    order=place(shopper,'v1').json()['id'];mine=lambda:shopper.get(f'/api/v1/orders/{order}').json()
    assert mine()['delivery_fee_pending'] and mine()['can_cancel'] and Decimal(mine()['total'])==goods
    assert [(v['id'],v['delivery_fee']) for v in manager.get(f'/api/v1/orders/{order}/vehicles').json()]==[(bike,'70.00'),(van,'200.00')]
    assert shopper.get(f'/api/v1/orders/{order}/vehicles').status_code==403
    assert accept(manager,order,'none').status_code==422 and accept(manager,order,'off',vehicle_type_id=off).status_code==409
    assert accept(manager,order,vehicle_type_id=bike).status_code==200
    o=mine();assert (o['vehicle_name'],Decimal(o['delivery_fee']),Decimal(o['total']))==('2 wheeler',70,goods+70) and not o['delivery_fee_pending'] and o['can_cancel']
    assert '2 wheeler' in o['events'][-1]['note'] and '70.00' in o['events'][-1]['note']
    # Changing the price list later never changes an accepted order.
    admin.put(f'{TYPES}/{bike}',json={'name':'2 wheeler','delivery_slabs':[{'up_to_km':'10','fee':'999'}]});assert Decimal(mine()['delivery_fee'])==70
    change=lambda v:manager.put(f'/api/v1/orders/{order}/vehicle',json={'vehicle_type_id':v})
    assert Decimal(change(van).json()['delivery_fee'])==200
    step(manager,order,'prepare');assert not mine()['can_cancel']
    assert Decimal(change(bike).json()['delivery_fee'])==200,'no increase once packing started'
    step(manager,order,'ready')
    assert manager.post(f'/api/v1/orders/{order}/payment',json={'payment_method':'upi','expected_total':mine()['total']}).status_code==200
    assert change(van).status_code==409


def test_customer_may_decline_the_charge_before_packing(monkeypatch):
    admin=login();shopper=customer('9876543210');vehicle(admin,'2 wheeler',(12,40));van=vehicle(admin,'4 wheeler',(12,200))
    order=place(shopper,'v2').json()['id'];assert accept(admin,order,vehicle_type_id=van).status_code==200
    gone=shopper.post(f'/api/v1/orders/{order}/transition',json={'action':'cancel'},headers={'Idempotency-Key':'no'})
    assert gone.status_code==200 and gone.json()['status']=='cancelled'


def test_vehicles_that_cost_the_same_leave_the_charge_known_and_kept():
    admin=login();shopper=customer('9876543210')
    a=vehicle(admin,'2 wheeler');vehicle(admin,'4 wheeler')
    q=quote(shopper);assert not q['delivery_fee_pending'] and Decimal(q['delivery_fee'])>0
    order=place(shopper,'v3').json()['id']
    admin.put(f'{TYPES}/{a}',json={'name':'2 wheeler','delivery_slabs':[{'up_to_km':'12','fee':'500'}]})
    assert accept(admin,order,vehicle_type_id=a).status_code==200
    o=shopper.get(f'/api/v1/orders/{order}').json();assert o['delivery_fee']==q['delivery_fee'] and not o['can_cancel']


def test_no_vehicle_goes_that_far_so_the_branch_charge_applies(monkeypatch):
    admin=login();shopper=customer('9876543210');vehicle(admin,'2 wheeler',(5,40));assert admin.put('/api/v1/admin/branches/1',json=branch_data()).status_code==200
    monkeypatch.setattr('app.core.services.distance',lambda *a:12.0)
    assert Decimal(quote(shopper)['delivery_fee'])==60
    order=place(shopper,'v4').json()['id'];options=lambda:[(v['name'],Decimal(v['delivery_fee'])) for v in admin.get(f'/api/v1/orders/{order}/vehicles').json()]
    assert options()==[('2 wheeler',60)]
    van=vehicle(admin,'4 wheeler',(20,200));assert options()==[('4 wheeler',60)],'the promised charge stays, and only a vehicle that goes that far is offered'
    assert accept(admin,order,vehicle_type_id=van).status_code==200 and Decimal(shopper.get(f'/api/v1/orders/{order}').json()['delivery_fee'])==60


def test_all_vehicles_switched_off_after_the_order():
    admin=login();shopper=customer('9876543210');ids=[vehicle(admin,'2 wheeler',(12,40)),vehicle(admin,'4 wheeler',(12,200))]
    order=place(shopper,'v5').json()['id']
    for i,name in zip(ids,('2 wheeler','4 wheeler')):admin.put(f'{TYPES}/{i}',json={'name':name,'active':False})
    assert accept(admin,order).status_code==200
    with SessionLocal() as db:charge=db.get(Branch,1).delivery_fee
    o=shopper.get(f'/api/v1/orders/{order}').json();assert Decimal(o['delivery_fee'])==charge and not o['delivery_fee_pending']


def test_order_is_stopped_when_the_charge_changed_since_the_customer_saw_it():
    admin=login();shopper=customer('9876543210');q=quote(shopper)
    body={'branch_id':1,'method':'delivery','phone':'9876543210','latitude':11.341,'longitude':77.7172,'items':[{'variant_id':1,'quantity':'2'}],'expected_delivery_fee':q['delivery_fee']}
    admin.put(TYPES+'/branch-pricing/1',json={'delivery_fee':'250','delivery_slabs':[]})
    stopped=shopper.post('/api/v1/orders',json=body,headers={'Idempotency-Key':'s'});assert stopped.status_code==409 and 'delivery charge' in stopped.json()['detail']
    assert shopper.post('/api/v1/orders',json={**body,'expected_delivery_fee':'250'},headers={'Idempotency-Key':'s2'}).status_code==201


def test_edge_of_the_radius_and_changing_it_with_the_charges(monkeypatch):
    admin=login();shopper=customer('9876543210');assert admin.put('/api/v1/admin/branches/1',json=branch_data()).status_code==200
    monkeypatch.setattr('app.core.services.distance',lambda *a:20.004);assert quote(shopper)['covered']
    monkeypatch.setattr('app.core.services.distance',lambda *a:20.006);assert not quote(shopper)['covered']
    slabs=[{'up_to_km':'20','fee':'60'},{'up_to_km':'30','fee':'90'}]
    assert admin.put(TYPES+'/branch-pricing/1',json={'delivery_fee':'0','delivery_slabs':slabs}).status_code==422
    saved=admin.put(TYPES+'/branch-pricing/1',json={'radius_km':'30','delivery_fee':'0','delivery_slabs':slabs});assert saved.status_code==200 and Decimal(saved.json()['radius_km'])==30
    assert quote(shopper)['delivery_fee']=='90.00'
    i=vehicle(admin,'2 wheeler',active=False);assert admin.put(f'{TYPES}/{i}',json={'name':'Two wheeler'}).json()['active'] is False
