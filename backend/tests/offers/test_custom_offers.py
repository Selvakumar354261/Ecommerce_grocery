"""Buy-get, combo, spend steps, chosen customers and offers on counter bills."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.main import app
from app.models import OfferRedemption, POSCustomer, ReferralRewardEntry, Sale, SaleItem, SystemSetting, Variant, now
from app.offers.offers import share
from conftest import login
from test_offers import basket, make, order
from test_saved_addresses import customer

# Demo prices: 1 rice 1 kg ₹78 · 2 rice 5 kg ₹375 · 3 loose rice ₹74/kg · 4 oil 1 l ₹245 · 10 dal ₹165 · 11 jaggery ₹62
MOBILE='9876501234'

def key():return {'Idempotency-Key':str(uuid4())}
def cart(*lines):return [{'variant_id':v,'quantity':str(q)} for v,q in lines]

def quote(till,items,mobile=MOBILE,**changes):
    ident=till.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':mobile,'customer_name':'TEST BUYER'}).json()['customer_id']
    r=till.post('/api/v1/pos/rewards/quote',json={'branch_id':1,'customer_id':ident,'customer_mobile':mobile,'items':items,'payment_method':'upi',**changes})
    assert r.status_code==200,r.text
    return r.json()

def bill(till,items,mobile=MOBILE,headers=None,**changes):
    return till.post('/api/v1/sales',json={'branch_id':1,'customer_mobile':mobile,'customer_name':'TEST BUYER','items':items,'payment_method':'upi',**changes},headers=headers or key())

def online(client,items,**changes):
    r=client.post('/api/v1/checkout/branches',json=basket(items=items,**changes));assert r.status_code==200,r.text
    return next(b for b in r.json() if b['id']==1)

def buy_get(admin,buy=2,get=1,value='100',rules=None,**changes):
    return make(admin,name='Buy and get',discount_type='buy_get',value=value,rules={'buy_quantity':str(buy),'get_quantity':str(get),**(rules or {})},**changes)

def saving(till,*lines,**changes):return quote(till,cart(*lines),**changes)['offer_discount']


def test_buy_two_get_one_of_the_same_product():
    admin=login();till=login('cashier@gmail.com');buy_get(admin,product_ids=[1])
    assert saving(till,(1,2))=='0'
    assert saving(till,(1,3))=='78.00' and saving(till,(1,5))=='78.00' and saving(till,(1,6))=='156.00'
    # Two sizes do not add up unless mixing is allowed, and other products never count.
    assert saving(till,(1,2),(2,1))=='0' and saving(till,(4,3))=='0'


def test_mixed_products_give_the_cheapest_free_and_loose_goods_count_by_weight():
    admin=login();till=login('cashier@gmail.com');buy_get(admin,rules={'mix':True,'max_per_bill':1})
    assert saving(till,(1,1),(4,1),(10,1))=='78.00'
    assert saving(till,(1,3),(4,3))=='78.00'
    # 1 pack and 2 kg are not three of anything; 3 kg is one free kilogram.
    assert saving(till,(4,1),(3,2))=='0' and saving(till,(3,3))=='74.00'


def test_second_item_half_price_and_a_different_free_product():
    admin=login();till=login('cashier@gmail.com')
    half=buy_get(admin,1,1,'50',variant_ids=[1]);assert saving(till,(1,2))=='39.00'
    assert admin.put(f"/api/v1/admin/offers/{half['id']}",json={k:v for k,v in half.items() if k not in ('id','uses','saved','state','losing')}|{'active':False}).status_code==200
    buy_get(admin,1,1,variant_ids=[2],rules={'get_variant_ids':[11]})
    assert saving(till,(2,1))=='0' and saving(till,(11,2))=='0'
    assert saving(till,(2,1),(11,2))=='62.00' and saving(till,(2,2),(11,3))=='124.00'
    near=quote(till,cart((2,1)))['offer_hints'][0]
    assert near['text']=='Add 1 × Organic Jaggery · 500 g sealed pack: it is free.' and near['variant_id']==11 and near['saving']=='62.00'


def test_combo_price_counts_sets_and_never_raises_a_price():
    admin=login();till=login('cashier@gmail.com')
    make(admin,name='Rice and oil',discount_type='combo',value='300',rules={'combo':[{'variant_id':1,'quantity':'1'},{'product_id':2,'quantity':'1'}]})
    assert saving(till,(1,1))=='0' and saving(till,(1,1),(4,1))=='23.00' and saving(till,(1,3),(4,2))=='46.00'
    near=quote(till,cart((4,1)))['offer_hints']
    assert near[0]['text']=='Add 1 × Heritage Ponni Rice · 1 kg sealed pack to complete the combo for ₹300.'
    make(admin,name='Bad deal',discount_type='combo',value='9000',rules={'combo':[{'variant_id':10,'quantity':'2'}]})
    assert saving(till,(10,2))=='0'


def test_spend_steps_use_the_highest_step_reached():
    admin=login();till=login('cashier@gmail.com')
    make(admin,name='Spend more',discount_type='tiers',value=None,rules={'tiers':[{'spend':'300','kind':'fixed','value':'20'},{'spend':'700','kind':'percent','value':'10'}]})
    assert saving(till,(4,1))=='0' and saving(till,(2,1))=='20.00' and saving(till,(2,2))=='75.00'
    assert quote(till,cart((4,1)))['offer_hints'][0]['text']=='Spend ₹55 more to save ₹20.'
    assert quote(till,cart((2,1)))['offer_hints'][0]['text']=='Spend ₹325 more to save ₹70.'


def test_groups_sizes_and_amount_off_each_item():
    admin=login();till=login('cashier@gmail.com')
    make(admin,name='Rice group',categories=['Rice'],discount_type='percent',value='10')
    assert saving(till,(1,1),(4,1))=='7.80'
    make(admin,name='Five off each litre',value='5',variant_ids=[4],rules={'per_item':True})
    assert saving(till,(4,3))=='15.00' and saving(till,(4,3),(1,10))=='78.00'


def test_counter_bill_uses_the_best_offer_and_every_record_agrees():
    admin=login();till=login('cashier@gmail.com')
    make(admin,name='Small',value='5');best=make(admin,name='Ten percent',discount_type='percent',value='10')
    items=cart((1,1),(4,1),(10,1))  # 78 + 245 + 165 = 488
    price=quote(till,items);assert (price['subtotal'],price['offer_name'],price['offer_discount'],price['total'])==('488.00','Ten percent','48.80','439.20')
    # A till that has not shown the offer must not take a payment.
    assert bill(till,items).status_code==409 and bill(till,items,expected_offer_discount='5').status_code==409
    assert bill(till,items,expected_offer_discount='48.80',payment_method='cash',amount_tendered='439').status_code==422
    headers=key();done=bill(till,items,headers=headers,expected_offer_discount='48.80',payment_method='cash',amount_tendered='500')
    assert done.status_code==201,done.text
    assert done.json()['total']=='439.20' and done.json()['change_due']=='60.80' and done.json()['offer_name']=='Ten percent'
    assert bill(till,items,headers=headers,expected_offer_discount='48.80',payment_method='cash',amount_tendered='500').json()==done.json()
    with SessionLocal() as db:
        sale=db.get(Sale,done.json()['id']);rows=db.scalars(select(SaleItem).where(SaleItem.sale_id==sale.id)).all()
        assert sale.offer_id==best['id'] and sale.subtotal==Decimal('488') and sale.offer_discount==Decimal('48.80')
        assert sum(x.line_total for x in rows)==sale.total and sum(x.offer_discount for x in rows)==sale.offer_discount
        uses=db.scalars(select(OfferRedemption)).all();assert [(x.sale_id,x.order_id,x.mobile) for x in uses]==[(sale.id,None,MOBILE)]
    listed=next(x for x in admin.get('/api/v1/admin/offers').json() if x['id']==best['id'])
    assert listed['uses']==1 and listed['saved']=='48.80'
    receipt=till.get(f"/api/v1/sales/{done.json()['id']}").json()
    assert receipt['offer_name']=='Ten percent' and receipt['offer_discount']=='48.80'
    # The cashier may take the offer off.
    assert quote(till,items,skip_offer=True)['total']=='488.00'
    plain=bill(till,items,skip_offer=True);assert plain.status_code==201 and plain.json()['total']=='488.00' and plain.json()['offer_name'] is None


def test_returning_the_paid_item_does_not_leave_the_free_one_behind():
    admin=login();till=login('cashier@gmail.com');manager=login('manager@gmail.com')
    buy_get(admin,1,1,variant_ids=[2],rules={'get_variant_ids':[11]})
    ident=bill(till,cart((2,1),(11,1)),expected_offer_discount='62').json()['id']
    items={x['variant_id']:x for x in till.get(f'/api/v1/sales/{ident}').json()['items']}
    # ₹375 was paid for goods worth ₹437, so each item gives back its share.
    assert items[2]['line_total']=='321.80' and items[11]['line_total']=='53.20'
    one=manager.post(f'/api/v1/sales/{ident}/returns',json={'item_id':items[2]['id'],'quantity':'1','reason':'Changed mind','condition':'sellable'},headers=key())
    assert one.status_code==200,one.text;assert one.json()['refund']=='321.80'
    two=manager.post(f'/api/v1/sales/{ident}/return-exchange',json={'returns':[{'item_id':items[11]['id'],'quantity':'1','condition':'sellable'}],'replacements':[],'reason':'Changed mind','settlement_method':'cash'},headers=key())
    assert two.status_code==200,two.text;assert two.json()['return_total']=='53.20'
    with SessionLocal() as db:assert db.get(Sale,ident).refunded==Decimal('375')


def test_offer_and_reward_discount_work_together():
    admin=login();till=login('cashier@gmail.com');make(admin,discount_type='percent',value='10')
    first=bill(till,cart((1,1)),expected_offer_discount='7.80').json()['id']
    with SessionLocal.begin() as db:
        db.add(ReferralRewardEntry(mobile=MOBILE,sale_id=first,buyer_id=db.scalar(select(POSCustomer.id).where(POSCustomer.mobile==MOBILE)),kind='earn',amount=Decimal('500'),operation_key='test',details={}))
    items=cart((4,1),(10,1))  # 410, less 41 = 369
    assert quote(till,items,reward_discount='19')['total']=='350.00'
    done=bill(till,items,expected_offer_discount='41',reward_discount='19')
    assert done.status_code==201,done.text;assert done.json()['total']=='350.00'
    assert bill(till,items,expected_offer_discount='41',reward_discount='370').status_code==422
    whole=bill(till,items,expected_offer_discount='41',reward_discount='369');assert whole.status_code==201 and whole.json()['total']=='0.00'
    with SessionLocal() as db:
        for ident in (done.json()['id'],whole.json()['id']):
            sale=db.get(Sale,ident);assert db.scalar(select(func.sum(SaleItem.line_total)).where(SaleItem.sale_id==ident))==sale.total


def test_counter_and_online_offers_stay_in_their_place():
    admin=login();till=login('cashier@gmail.com');shopper=customer('9876543210')
    make(admin,name='Shop only',value='30',channel='counter');make(admin,name='Web only',value='10',channel='online')
    assert quote(till,cart((1,2)))['offer_name']=='Shop only'
    assert online(shopper,cart((1,2)))['offer_name']=='Web only'
    make(admin,name='Shop code',code='SHOP',value='40',channel='counter')
    assert 'only in our shops' in online(shopper,cart((1,2)),voucher_code='SHOP')['offer_message']
    assert quote(till,cart((1,2)),voucher_code='shop')['offer_discount']=='40.00'
    assert bill(till,cart((1,2)),voucher_code='SHOP',expected_offer_discount='40').status_code==201
    assert bill(till,cart((1,2)),voucher_code='NOPE').status_code==422
    # Shoppers see running open offers only; nothing about codes or counter offers.
    assert [x['name'] for x in TestClient(app).get('/api/v1/offers').json()]==['Web only']


def test_chosen_new_and_wholesale_customers():
    admin=login();till=login('cashier@gmail.com');shopper=customer('9876543210')
    chosen=make(admin,name='For you',value='50',customer_group='selected',customer_mobiles=[MOBILE,'9876543210'])
    assert saving(till,(1,1))=='50.00' and saving(till,(1,1),mobile='9876509999')=='0'
    assert online(shopper,cart((1,1)))['discount']=='50.00' and online(TestClient(app),cart((1,1)))['discount']=='0'
    assert {x['mobile']:x['name'] for x in admin.get(f"/api/v1/admin/offers/{chosen['id']}/customers").json()}[MOBILE]=='TEST BUYER'
    make(admin,name='Welcome',value='60',customer_group='new')
    assert quote(till,cart((1,1)))['offer_name']=='Welcome'
    assert bill(till,cart((1,1)),expected_offer_discount='60').status_code==201
    assert quote(till,cart((1,1)))['offer_name']=='For you'
    # A first purchase at the counter also ends "new customer" online, and the other way round.
    assert bill(till,cart((1,1)),mobile='9876543210',expected_offer_discount='60').status_code==201
    assert online(shopper,cart((1,1)))['offer_name']=='For you'
    with SessionLocal.begin() as db:
        for v in db.scalars(select(Variant)):v.wholesale_price=v.price-10
    make(admin,name='Trade',value='65',customer_group='wholesaler')
    assert quote(till,cart((1,1)))['offer_name']=='For you'
    till.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':MOBILE,'customer_type':'wholesaler'})
    assert quote(till,cart((1,1)))['offer_name']=='Trade'


def test_customer_limit_counts_counter_and_online_together():
    admin=login();till=login('cashier@gmail.com');shopper=customer('9876543210')
    make(admin,value='20',per_customer_limit=1)
    assert bill(till,cart((1,2)),mobile='9876543210',expected_offer_discount='20').status_code==201
    assert online(shopper,cart((1,2)))['discount']=='0'
    assert order(shopper,expected_discount='0').status_code==201
    assert saving(till,(1,2),mobile='9876543210')=='0' and saving(till,(1,2))=='20.00'


def test_last_use_is_shared_safely_between_a_bill_and_an_order():
    admin=login();till=login('cashier@gmail.com');shopper=customer('9876543210');make(admin,value='20',total_limit=1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs=[pool.submit(lambda:bill(till,cart((1,2)),expected_offer_discount='20')),pool.submit(lambda:order(shopper,expected_discount='20'))]
        assert sorted(x.result().status_code for x in jobs)==[201,409]
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(OfferRedemption))==1


def test_bills_and_orders_for_one_product_never_block_each_other():
    till=login('cashier@gmail.com');shopper=customer('9876543210')
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs=[pool.submit((lambda:bill(till,cart((1,1)))) if i%2 else (lambda:order(shopper,items=cart((1,1))))) for i in range(24)]
        assert [x.result().status_code for x in jobs]==[201]*24


def test_rules_are_checked_and_leftovers_dropped():
    admin=login()
    def refused(text,**data):
        r=admin.post('/api/v1/admin/offers',json={'name':'Offer','discount_type':'fixed','value':'5',**data});assert r.status_code==422,r.text;assert text in r.text,r.text
    refused('how many to buy',discount_type='buy_get',value='100')
    refused('at least two items',discount_type='combo',rules={'combo':[{'variant_id':1}]})
    refused('only once',discount_type='combo',rules={'combo':[{'variant_id':1},{'variant_id':1}]})
    refused('own sizes',discount_type='combo',rules={'combo':[{'variant_id':1},{'product_id':1}]})
    refused('no longer exists',discount_type='combo',rules={'combo':[{'variant_id':1},{'variant_id':999}]})
    refused('higher spend',discount_type='tiers',value=None,rules={'tiers':[{'spend':'500','kind':'fixed','value':'5'},{'spend':'400','kind':'fixed','value':'9'}]})
    refused('less than the amount',discount_type='tiers',value=None,rules={'tiers':[{'spend':'50','kind':'fixed','value':'50'}]})
    refused('at least one customer',customer_group='selected');refused('group no longer',categories=['Nothing'])
    refused('Enter the discount',value=None)
    kept=make(admin,discount_type='percent',value='5',customer_mobiles=[MOBILE],rules={'tiers':[{'spend':'50','kind':'fixed','value':'5'}]})
    assert kept['rules']=={} and kept['customer_mobiles']==[]


def test_example_bill_matches_the_engine_and_saves_nothing():
    admin=login()
    def show(**data):
        r=admin.post('/api/v1/admin/offers/example',json={'name':'Offer','value':'100',**data});assert r.status_code==200,r.text;return r.json()
    three=show(discount_type='buy_get',variant_ids=[1],rules={'buy_quantity':'2','get_quantity':'1'})
    assert three['lines']==[{'name':'Heritage Ponni Rice · 1 kg sealed pack','unit':'pack','quantity':'3','line_total':'234.00'}] and three['total']=='156.00'
    dear=show(discount_type='combo',value='900',rules={'combo':[{'variant_id':1},{'variant_id':4}]})
    assert dear['saving']=='0' and 'normally cost ₹323' in dear['note']
    assert Decimal(show(discount_type='percent',value='10',min_spend='500')['subtotal'])>=500
    assert Decimal(show(discount_type='tiers',value=None,rules={'tiers':[{'spend':'300','kind':'fixed','value':'20'}]})['saving'])==20
    assert admin.get('/api/v1/admin/offers').json()==[]
    assert login('cashier@gmail.com').post('/api/v1/admin/offers/example',json={'name':'Offer','discount_type':'fixed','value':'1'}).status_code==403


def test_sharing_a_saving_is_exact_for_awkward_amounts():
    for amounts,discount in ((['0.01','0.01','0.01'],'0.02'),(['33.33','33.33','33.34'],'10.00'),(['0.01','999.99'],'500.00'),(['1.00','2.00','3.00'],'5.99')):
        lines=[{'variant_id':i,'line_total':Decimal(x)} for i,x in enumerate(amounts)];parts=share(lines,lines,Decimal(discount))
        assert sum(parts)==Decimal(discount) and all(0<=p<=x['line_total'] for p,x in zip(parts,lines))


def test_slow_sellers_come_from_stock_and_real_sales():
    from app.models import Movement, Stock
    admin=login();till=login('cashier@gmail.com');manager=login('manager@gmail.com');shopper=customer('9876543210')
    def slow(**params):
        r=admin.get('/api/v1/admin/offers/slow-products',params={'limit':50,**params});assert r.status_code==200,r.text;return r.json()
    first=slow()
    # Nothing sold yet: the most money lying in stock comes first, and new goods carry their arrival date.
    assert all(x['sold']=='0' and x['since'] for x in first)
    assert [Decimal(x['value']) for x in first]==sorted((Decimal(x['value']) for x in first),reverse=True)
    sale=bill(till,cart((1,3),(10,2))).json()['id'];assert order(shopper,items=cart((4,2))).status_code==201
    now_slow={x['variant_id']:x for x in slow(branch_id=1)}
    assert (now_slow[1]['sold'],now_slow[1]['stock'],now_slow[4]['sold'])==('3','37','2')
    order_of=[x['variant_id'] for x in slow(branch_id=1)];assert set(order_of[-3:])=={1,4,10}
    assert {x['variant_id']:x['sold'] for x in slow(branch_id=2)}[1]=='0'
    line=next(x for x in till.get(f'/api/v1/sales/{sale}').json()['items'] if x['variant_id']==10)
    assert manager.post(f'/api/v1/sales/{sale}/returns',json={'item_id':line['id'],'quantity':'2','reason':'Changed mind','condition':'sellable'},headers=key()).status_code==200
    assert {x['variant_id']:x['sold'] for x in slow(branch_id=1)}[10]=='0'
    with SessionLocal.begin() as db:
        for x in db.scalars(select(Stock).where(Stock.variant_id==2)):x.on_hand=0        # nothing to clear
        for x in db.scalars(select(Stock).where(Stock.variant_id==1,Stock.branch_id==1)):x.on_hand=1   # nearly sold out
        for x in db.scalars(select(Movement).where(Movement.variant_id==3)):x.created_at=now()-timedelta(days=90)
    left={x['variant_id']:x for x in slow(branch_id=1)}
    assert 2 not in left and 1 not in left and left[3]['since'] is None
    assert till.get('/api/v1/admin/offers/slow-products').status_code==403
