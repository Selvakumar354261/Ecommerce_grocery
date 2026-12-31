"""Offers must leave a profit: the check while making one, and the refusal to save a losing one."""
from decimal import Decimal

from app.core.db import SessionLocal
from app.models import POSCustomer, Variant
from conftest import login
from test_custom_offers import MOBILE, bill, cart, quote
from test_offers import make

OFFERS='/api/v1/admin/offers'
# Demo prices: 1 rice 1 kg ₹78 · 2 rice 5 kg ₹375 · 3 loose rice ₹74/kg · 4 oil 1 l ₹245 · 10 dal ₹165 · 11 jaggery ₹62

def costs(**changes):
    """Costs by option, like v1='70'. Wholesale prices are cleared unless given as w1."""
    with SessionLocal.begin() as db:
        for v in db.query(Variant):
            v.cost_price=changes.get(f'v{v.id}');v.wholesale_price=changes.get(f'w{v.id}');v.wholesale_price_slabs=[];v.retail_price_slabs=changes.get(f's{v.id}') or []

def body(**changes):return {'name':'Offer','discount_type':'percent','value':'10',**changes}
def check(admin,**changes):
    r=admin.post(OFFERS+'/profit',json=body(**changes));assert r.status_code==200,r.text;return r.json()
def refused(admin,**changes):
    r=admin.post(OFFERS,json=body(**changes));assert r.status_code==422,r.text;return r.json()['detail']


def test_percent_shows_profit_before_and_after_and_a_losing_offer_is_not_saved():
    admin=login();costs(v1='70.20',v4='200')
    found=check(admin,variant_ids=[1,4,10])
    rice,oil,dal=(next(x for x in found['rows'] if x['variant_id']==i) for i in (1,4,10))
    assert (rice['before'],rice['after'],rice['profit'],rice['state'])==('10.0','0.0','0.00','ok')   # exactly at cost is no loss
    assert (oil['before'],oil['after'],oil['after_price'],oil['profit'])==('18.4','9.3','220.50','20.50')
    assert dal['state']=='unknown' and dal['cost'] is None and (found['safe'],found['loss'],found['unknown'])==(2,0,1)
    losing=check(admin,value='18',variant_ids=[1,4,10])
    assert losing['losing_ids']==[1] and losing['safe_values']==['10.00'] and losing['rows'][0]['variant_id']==1
    assert 'Heritage Ponni Rice' in refused(admin,value='18',variant_ids=[1,4,10])
    assert make(admin,discount_type='percent',value='10',variant_ids=[1,4,10])['losing']==0
    assert admin.post(OFFERS,json=body(value='18',variant_ids=[1],active=False)).status_code==201


def test_rupees_steps_and_limits_use_the_smallest_bill_that_gets_the_offer():
    admin=login();costs(v1='68',v4='200')
    # ₹50 off needs ₹390 of rice at ₹10 profit per ₹78; one ₹245 oil earns only ₹45.
    assert check(admin,discount_type='fixed',value='50',variant_ids=[4])['safe_values']==['45.00']
    assert check(admin,discount_type='fixed',value='50',min_spend='390',variant_ids=[1])['loss']==0
    assert check(admin,discount_type='fixed',value='50.01',min_spend='390',variant_ids=[1])['loss']==1
    assert check(admin,discount_type='fixed',value='10',rules={'per_item':True},variant_ids=[1])['loss']==0
    assert check(admin,discount_type='fixed',value='11',rules={'per_item':True},variant_ids=[1])['safe_values']==['10.00']
    # 20% off costs more than the profit, unless a cap keeps it within what the smallest bill earns.
    assert check(admin,value='20',max_discount='10',variant_ids=[1])['loss']==0
    assert check(admin,value='20',max_discount='11',variant_ids=[1])['loss']==1
    steps=check(admin,discount_type='tiers',value=None,rules={'tiers':[{'spend':'390','kind':'fixed','value':'50'},{'spend':'780','kind':'percent','value':'20'}]},variant_ids=[1])
    assert steps['loss']==1 and steps['safe_values']==['50.00','12.82']


def test_free_goods_are_paid_for_by_the_others():
    admin=login();costs(v1='52',v2='300',v4='200',v11='61')
    free={'discount_type':'buy_get','value':'100'}
    assert check(admin,**free,rules={'buy_quantity':'2','get_quantity':'1'},variant_ids=[1])['rows'][0]['after']=='0.0'
    assert check(admin,**free,rules={'buy_quantity':'1','get_quantity':'1'},variant_ids=[1])['safe_values']==['66.66']
    # Mixed: jaggery at ₹1 profit can be bought while jaggery is free, but not beside dearer rice being free.
    mixed=check(admin,**free,rules={'buy_quantity':'2','get_quantity':'1','mix':True},variant_ids=[1,11])
    assert mixed['losing_ids']==[11] and next(x for x in mixed['rows'] if x['variant_id']==1)['state']=='ok'
    gift={'buy_quantity':'1','get_quantity':'1','get_variant_ids':[11]}
    assert check(admin,**free,rules=gift,variant_ids=[2])['rows'][0]['profit']=='7.00'      # (75 - 61) over two items
    assert check(admin,**free,rules=gift,variant_ids=[4])['loss']==1
    costs(v2='300');unknown=check(admin,**free,rules=gift,variant_ids=[2]);assert (unknown['safe'],unknown['unknown'])==(0,1)


def test_combo_needs_a_price_above_its_costs():
    admin=login();costs(v1='70',v4='200');rules={'combo':[{'variant_id':1,'quantity':'2'},{'variant_id':4}]}
    good=check(admin,discount_type='combo',value='350',rules=rules)
    assert good['total']=={'customer':'Retail','usual':'401.00','cost':'340.00','pays':'350.00','profit':'10.00','percent':'2.9'}
    assert check(admin,discount_type='combo',value='339',rules=rules)['safe_values']==['340.00']
    assert 'cost ₹340.00' in refused(admin,discount_type='combo',value='339',rules=rules)
    # Any size of a product may be taken, so the one that costs most decides.
    assert check(admin,discount_type='combo',value='400',rules={'combo':[{'product_id':1},{'variant_id':4}]})['unknown']==1
    costs(v1='70',v2='300',v3='50',v4='200');assert check(admin,discount_type='combo',value='400',rules={'combo':[{'product_id':1},{'variant_id':4}]})['total']['cost']=='500.00'


def test_wholesale_and_quantity_prices_count_only_for_those_who_get_them():
    admin=login();costs(v1='60',w1='66',s1=[{'from_qty':'10','price':'64'}])
    with SessionLocal.begin() as db:db.add(POSCustomer(mobile=MOBILE,name='SHOP',customer_type='wholesaler',public_code='CUS-1'))
    def limit(**changes):
        found=check(admin,value='30',variant_ids=[1],**changes);return found['safe_values'][0],found['rows'][0]['customer']
    assert limit()==('6.25','Retail')                                   # ten or more at ₹64
    with SessionLocal.begin() as db:db.get(Variant,1).retail_price_slabs=[]
    assert limit()==('9.09','Wholesale') and limit(channel='online')==('23.07','Retail') and limit(customer_group='retailer')==('23.07','Retail')
    assert limit(customer_group='wholesaler',channel='counter')==('9.09','Wholesale')
    assert limit(customer_group='selected',customer_mobiles=[MOBILE],channel='counter')==('9.09','Wholesale')
    assert limit(customer_group='selected',customer_mobiles=['9876500000'])==('23.07','Retail')


def test_a_risen_cost_is_pointed_out_and_the_offer_can_only_be_paused():
    admin=login();costs(v1='60');offer=make(admin,discount_type='percent',value='10',variant_ids=[1])
    costs(v1='75');listed=admin.get(OFFERS).json();listed=listed['items'] if isinstance(listed,dict) else listed
    assert listed[0]['losing']==1
    change=lambda **x:admin.put(f'{OFFERS}/{offer["id"]}',json=body(variant_ids=[1],**x))
    assert change().status_code==422 and change(active=False).json()['losing']==0 and change().status_code==422 and change(value='3').status_code==200


def test_the_check_agrees_with_real_bills():
    """Every kind at its safe limit: the smallest bill keeps its cost, and one step more does not."""
    admin=login();till=login('cashier@gmail.com');cost={1:Decimal('61.30'),10:Decimal('140.10')};costs(v1='61.30',v10='140.10')
    cases=[(dict(discount_type='percent',value='90'),1,Decimal('.5')),(dict(discount_type='fixed',value='70',min_spend='200'),3,1),
        (dict(discount_type='fixed',value='70',rules={'per_item':True}),1,1),(dict(discount_type='buy_get',value='100',rules={'buy_quantity':'2','get_quantity':'2'}),4,Decimal('.5'))]
    for data,quantity,step in cases:
        for variant in (1,10):
            limit=Decimal(check(admin,**data,variant_ids=[variant])['safe_values'][0])
            for value,safe in ((limit,True),(limit+step,False)):
                offer=admin.post(OFFERS,json=body(**{**data,'value':str(value)},variant_ids=[variant],active=safe));assert offer.status_code==201,offer.text
                if not safe:                       # saved only as paused, so switch it on behind the check
                    from app.models import Offer
                    with SessionLocal.begin() as db:db.get(Offer,offer.json()['id']).active=True
                shown=quote(till,cart((variant,quantity)));price={1:78,10:165}[variant]
                left=price*quantity-Decimal(shown['offer_discount'])-cost[variant]*quantity
                if safe:assert left>=Decimal('-.01'),(data,variant,left)
                elif data.get('min_spend') is None:assert left<0,(data,variant,left)
                from app.models import Offer
                with SessionLocal.begin() as db:db.get(Offer,offer.json()['id']).active=False


def test_costs_stay_with_administrators():
    admin=login();costs(v1='43.21',v4='200')
    assert next(x for x in admin.get(OFFERS+'/margins').json() if x['variant_id']==1)['cost_price']=='43.21'
    shown=admin.post(OFFERS+'/example',json=body(variant_ids=[1])).json();assert shown['profit']=={'amount':'26.99','percent':'38.4'}
    assert admin.post(OFFERS+'/example',json=body(variant_ids=[10])).json()['profit'] is None
    make(admin,discount_type='percent',value='10',variant_ids=[1])
    till=login('cashier@gmail.com')
    for client in (till,login('manager@gmail.com')):
        assert client.get(OFFERS+'/margins').status_code==403 and client.post(OFFERS+'/profit',json=body()).status_code==403
    seen=str(quote(till,cart((1,2))))+till.get('/api/v1/offers').text
    assert '43.21' not in seen and 'losing' not in seen and 'cost' not in seen
