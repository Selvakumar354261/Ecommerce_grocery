from decimal import Decimal
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import select,func
from app.core.db import SessionLocal
from app.models import Stock,Variant,SaleItem,ReferralRewardEntry
from conftest import login

REF='9876543210';BUYER='9876543211'

def configure(admin,**changes):
    data={'enabled':True,'retailer_percentage':'10','wholesaler_percentage':'5','eligible_purchases':2,**changes}
    r=admin.put('/api/v1/admin/settings/referral-rewards',json=data)
    assert r.status_code==200,r.text
    return r

def prepare(client,mobile=BUYER,**extra):
    r=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':mobile,'customer_name':'CUSTOMER','ration_card_number':'RC'+mobile,**extra})
    assert r.status_code==200,r.text
    return r.json()

def sale(client,mobile=BUYER,qty=1,**extra):
    r=client.post('/api/v1/sales',json={'branch_id':1,'customer_mobile':mobile,'items':[{'variant_id':1,'quantity':qty}],'payment_method':'upi',**extra},headers={'Idempotency-Key':str(uuid4())})
    return r

def wallet(client,mobile=REF):
    return Decimal(client.get('/api/v1/pos/rewards/balance',params={'mobile':mobile}).json()['balance'])

def setup():
    admin=login('admin@gmail.com');client=login('cashier@gmail.com')
    with SessionLocal.begin() as db:
        v=db.get(Variant,1);v.price=100;v.wholesale_price=80
        db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==1)).on_hand=100
    prepare(client,REF);prepare(client,referred_by_mobile=REF)
    configure(admin)
    return admin,client

def test_percentage_limit_and_partial_redemption():
    admin,client=setup()
    configure(admin,retailer_percentage='20',eligible_purchases=1)
    earned=sale(client,qty=10)
    assert earned.status_code==201,earned.text
    assert wallet(client)==200
    assert sale(client).status_code==201 and wallet(client)==200
    quote=client.post('/api/v1/pos/rewards/quote',json={'branch_id':1,'customer_id':prepare(client,REF)['customer_id'],'customer_mobile':REF,'items':[{'variant_id':1,'quantity':1}],'reward_discount':'50','payment_method':'upi'})
    assert quote.status_code==200 and Decimal(quote.json()['total'])==50
    redeemed=sale(client,REF,reward_discount='50')
    assert redeemed.status_code==201,redeemed.text
    assert Decimal(redeemed.json()['total'])==50 and wallet(client)==150
    with SessionLocal() as db:
        item=db.scalar(select(SaleItem).where(SaleItem.sale_id==redeemed.json()['id']))
        assert item.line_total==50 and item.reward_discount==50 and item.price==100

def test_wholesale_rate_settings_changes_and_idempotent_awards():
    admin,client=setup();prepare(client,customer_type='wholesaler')
    payload={'branch_id':1,'customer_mobile':BUYER,'items':[{'variant_id':1,'quantity':1}],'payment_method':'upi'}
    for _ in range(2):
        r=client.post('/api/v1/sales',json=payload,headers={'Idempotency-Key':'same-sale'})
        assert r.status_code==201,r.text
    assert wallet(client)==4
    configure(admin,wholesaler_percentage='10')
    assert sale(client).status_code==201 and wallet(client)==12
    configure(admin,wholesaler_percentage='50')
    assert sale(client).status_code==201 and wallet(client)==12
    with SessionLocal() as db:
        rows=db.scalars(select(ReferralRewardEntry).where(ReferralRewardEntry.kind=='earn').order_by(ReferralRewardEntry.id)).all()
        assert rows[0].amount==4 and rows[0].details['percentage']=='5'
        assert 'points' not in rows[0].details and 'point_value' not in rows[0].details

def test_legacy_point_setting_is_ignored_without_revaluing_credit():
    import json
    from app.models import SystemSetting
    admin,client=setup();assert sale(client,qty=10).status_code==201
    with SessionLocal.begin() as db:
        row=db.get(SystemSetting,'referral_rewards');old=json.loads(row.value);old['point_value']='999';row.value=json.dumps(old)
    current=admin.get('/api/v1/admin/settings/referral-rewards')
    assert current.status_code==200 and 'point_value' not in current.json()
    assert wallet(client)==100
    configure(admin,retailer_percentage='2')
    assert sale(client,qty=10).status_code==201 and wallet(client)==120

def test_excess_discount_permissions_and_full_reward_bill():
    admin,client=setup()
    assert sale(client,qty=10).status_code==201 and wallet(client)==100
    assert sale(client,REF,reward_discount='101').status_code==422
    assert sale(client,REF,qty=2,reward_discount='101').status_code==409
    assert sale(client,REF,reward_discount='-1').status_code==422
    full=sale(client,REF,reward_discount='100',payment_method='cash')
    assert full.status_code==201,full.text
    assert Decimal(full.json()['total'])==0 and full.json()['payments']==[] and wallet(client)==0
    assert client.put('/api/v1/admin/settings/referral-rewards',json={}).status_code==403
    assert admin.put('/api/v1/admin/settings/referral-rewards',json={'retailer_percentage':'101'}).status_code==422

def test_returns_restore_discount_not_cash_and_reverse_earned_rewards():
    admin,client=setup();manager=login('manager@gmail.com')
    bought=sale(client,qty=10);assert bought.status_code==201
    assert wallet(client)==100
    redeemed=sale(client,REF,reward_discount='50');assert redeemed.status_code==201,redeemed.text
    with SessionLocal() as db:item=db.scalar(select(SaleItem).where(SaleItem.sale_id==redeemed.json()['id']));item_id=item.id
    returned=manager.post(f"/api/v1/sales/{redeemed.json()['id']}/returns",json={'item_id':item_id,'quantity':1,'condition':'sellable','reason':'Customer return'},headers={'Idempotency-Key':'return-discounted'})
    assert returned.status_code==200,returned.text
    assert Decimal(returned.json()['refund'])==50 and wallet(client)==100
    with SessionLocal() as db:original=db.scalar(select(SaleItem).where(SaleItem.sale_id==bought.json()['id']));original_id=original.id
    r=manager.post(f"/api/v1/sales/{bought.json()['id']}/returns",json={'item_id':original_id,'quantity':10,'condition':'sellable','reason':'All goods returned'},headers={'Idempotency-Key':'return-original'})
    assert r.status_code==200,r.text
    assert wallet(client)==0

def test_concurrent_redemptions_cannot_spend_same_balance_twice():
    admin,client=setup();assert sale(client,qty=10).status_code==201
    other=login('cashier@gmail.com')
    with ThreadPoolExecutor(max_workers=2) as executor:
        results=list(executor.map(lambda c:sale(c,REF,reward_discount='80'),[client,other]))
    assert sorted(r.status_code for r in results)==[201,409]
    assert wallet(client)==20

def test_disabled_earning_keeps_credit_and_redemption_split_uses_net_amount():
    admin,client=setup();assert sale(client,qty=10).status_code==201
    configure(admin,enabled=False)
    assert sale(client).status_code==201 and wallet(client)==100
    sold=sale(client,REF,reward_discount='50',payment_method='split',payments=[{'method':'cash','amount':'20'},{'method':'upi','amount':'30'}])
    assert sold.status_code==201,sold.text
    assert Decimal(sold.json()['total'])==50 and wallet(client)==50

def test_exchange_return_quote_uses_net_cash_and_restores_rewards_once():
    admin,client=setup();manager=login('manager@gmail.com')
    assert sale(client,qty=10).status_code==201
    sold=sale(client,REF,reward_discount='50',qty=2)
    with SessionLocal() as db:item=db.scalar(select(SaleItem).where(SaleItem.sale_id==sold.json()['id']));item_id=item.id
    data={'returns':[{'item_id':item_id,'quantity':1,'condition':'sellable'}],'replacements':[],'settlement_method':'cash','reason':'Partial goods return'}
    quote=manager.post(f"/api/v1/sales/{sold.json()['id']}/return-exchange/quote",json=data)
    assert quote.status_code==200 and Decimal(quote.json()['refund_due'])==75
    for _ in range(2):
        returned=manager.post(f"/api/v1/sales/{sold.json()['id']}/return-exchange",json=data,headers={'Idempotency-Key':'same-partial-return'})
        assert returned.status_code==200,returned.text
    assert wallet(client)==75
    returned=manager.post(f"/api/v1/sales/{sold.json()['id']}/return-exchange",json=data,headers={'Idempotency-Key':'remaining-partial-return'})
    assert returned.status_code==200 and wallet(client)==100

def test_returns_of_spent_awards_carry_negative_balance_until_repaid():
    admin,client=setup();manager=login('manager@gmail.com')
    original=sale(client,qty=10);assert sale(client,REF,reward_discount='80').status_code==201
    with SessionLocal() as db:item=db.scalar(select(SaleItem).where(SaleItem.sale_id==original.json()['id']));item_id=item.id
    returned=manager.post(f"/api/v1/sales/{original.json()['id']}/returns",json={'item_id':item_id,'quantity':10,'condition':'sellable','reason':'Returned after reward spending'},headers={'Idempotency-Key':'reversal-after-spending'})
    assert returned.status_code==200 and wallet(client)==-80
    assert sale(client,REF,reward_discount='1').status_code==409
    assert sale(client,REF).status_code==201  # Ordinary billing is not blocked by reward debt.
