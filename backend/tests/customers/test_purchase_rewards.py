from decimal import Decimal
from uuid import uuid4
from sqlalchemy import select,func
from app.core.db import SessionLocal
from app.models import POSCustomer,ReferralRewardEntry,SaleItem,Variant,Stock
from conftest import login
from test_referral_rewards import prepare,sale,wallet,setup as referral_setup,REF,BUYER


def configure(admin,**changes):
    data={'enabled':True,'minimum_bill_amount':'500','retailer_percentage':'2','wholesaler_percentage':'5',**changes}
    response=admin.put('/api/v1/admin/settings/purchase-rewards',json=data)
    assert response.status_code==200,response.text


def setup():
    admin=login('admin@gmail.com');client=login('cashier@gmail.com')
    with SessionLocal.begin() as db:
        v=db.get(Variant,1);v.price=100;v.wholesale_price=80
        db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==1)).on_hand=100
    prepare(client,ration_card_number=None)
    return admin,client


def test_disabled_default_and_earning_without_ration_or_referrer():
    admin,client=setup()
    assert admin.get('/api/v1/admin/settings/purchase-rewards').json()['enabled'] is False
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==0
    configure(admin)
    assert sale(client,qty=4).status_code==201 and wallet(client,BUYER)==0
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==10
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==20
    detail=admin.get(f'/api/v1/admin/customers/{BUYER}').json()
    assert Decimal(detail['purchase_rewards_earned'])==20 and Decimal(detail['referral_rewards_earned'])==0
    assert detail['rewards_history'][0]['label']=='Purchase reward earned'


def test_wholesale_rate_and_discount_net_basis_and_later_redemption():
    admin,client=setup();configure(admin,minimum_bill_amount='300')
    prepare(client,customer_type='wholesaler',ration_card_number=None)
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==20
    configure(admin,minimum_bill_amount='400')
    response=sale(client,qty=5,reward_discount='10')
    assert response.status_code==201,response.text
    assert wallet(client,BUYER)==10
    configure(admin,enabled=False)
    assert sale(client,reward_discount='5').status_code==201 and wallet(client,BUYER)==5


def test_earning_is_idempotent_and_cannot_spend_same_bill_future_credit():
    admin,client=setup();configure(admin)
    assert sale(client,qty=5,reward_discount='1').status_code==409
    body={'branch_id':1,'customer_mobile':BUYER,'items':[{'variant_id':1,'quantity':5}],'payment_method':'upi'}
    headers={'Idempotency-Key':'purchase-credit-once'}
    for _ in range(2):assert client.post('/api/v1/sales',json=body,headers=headers).status_code==201
    assert wallet(client,BUYER)==10
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(ReferralRewardEntry).where(ReferralRewardEntry.kind=='purchase_earn'))==1


def test_both_programmes_award_and_reverse_independently():
    admin,client=referral_setup();configure(admin)
    bought=sale(client,qty=5);assert bought.status_code==201
    assert wallet(client,BUYER)==10 and wallet(client,REF)==50
    with SessionLocal() as db:ident=db.scalar(select(SaleItem.id).where(SaleItem.sale_id==bought.json()['id']))
    manager=login('manager@gmail.com')
    result=manager.post(f"/api/v1/sales/{bought.json()['id']}/returns",json={'item_id':ident,'quantity':5,'condition':'sellable','reason':'Return all'},headers={'Idempotency-Key':'return-both'})
    assert result.status_code==200,result.text
    assert wallet(client,BUYER)==0 and wallet(client,REF)==0


def test_return_below_snapshot_minimum_reverses_spent_credit_without_revaluing_settings():
    admin,client=setup();configure(admin)
    bought=sale(client,qty=5);assert bought.status_code==201
    assert sale(client,reward_discount='5').status_code==201 and wallet(client,BUYER)==5
    configure(admin,minimum_bill_amount='0',retailer_percentage='20')
    with SessionLocal() as db:ident=db.scalar(select(SaleItem.id).where(SaleItem.sale_id==bought.json()['id']))
    manager=login('manager@gmail.com')
    result=manager.post(f"/api/v1/sales/{bought.json()['id']}/return-exchange",json={'returns':[{'item_id':ident,'quantity':1,'condition':'sellable'}],'settlement_method':'cash','reason':'Return one'},headers={'Idempotency-Key':'purchase-return-minimum'})
    assert result.status_code==200,result.text
    assert wallet(client,BUYER)==-5


def test_configuration_validation_permissions_and_purchase_does_not_lock_ration_card():
    admin,client=setup();configure(admin)
    prepare(client,ration_card_number='CARD123')
    assert sale(client,qty=5).status_code==201
    assert prepare(client,ration_card_number='CARD456')['ration_card_number']=='CARD456'
    assert client.get('/api/v1/admin/settings/purchase-rewards').status_code==403
    assert client.put('/api/v1/admin/settings/purchase-rewards',json={}).status_code==403
    for bad in ({'retailer_percentage':'101'},{'minimum_bill_amount':'-1'},{'minimum_bill_amount':'0.001'}):
        assert admin.put('/api/v1/admin/settings/purchase-rewards',json=bad).status_code==422


def test_retail_and_wholesale_minimums_are_independent_and_snapshot_correct_limit():
    admin,client=setup()
    configure(admin,retailer_minimum_bill_amount='500',wholesaler_minimum_bill_amount='800')
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==10
    prepare(client,customer_type='wholesaler',ration_card_number=None)
    assert sale(client,qty=5).status_code==201 and wallet(client,BUYER)==10
    assert sale(client,qty=10).status_code==201 and wallet(client,BUYER)==50
    with SessionLocal() as db:
        rows=db.scalars(select(ReferralRewardEntry).where(ReferralRewardEntry.kind=='purchase_earn').order_by(ReferralRewardEntry.id)).all()
        assert Decimal(rows[0].details['minimum_bill_amount'])==500
        assert Decimal(rows[1].details['minimum_bill_amount'])==800


def test_legacy_minimum_reads_as_both_and_new_minimum_fields_are_validated():
    import json
    from app.models import SystemSetting
    admin,client=setup()
    with SessionLocal.begin() as db:db.add(SystemSetting(key='purchase_rewards',value=json.dumps({'enabled':True,'minimum_bill_amount':'650','retailer_percentage':'2','wholesaler_percentage':'5'})))
    result=admin.get('/api/v1/admin/settings/purchase-rewards').json()
    assert Decimal(result['retailer_minimum_bill_amount'])==650
    assert Decimal(result['wholesaler_minimum_bill_amount'])==650
    assert 'minimum_bill_amount' not in result
    result['wholesaler_minimum_bill_amount']='900'
    assert admin.put('/api/v1/admin/settings/purchase-rewards',json=result).status_code==200
    for field in ('retailer_minimum_bill_amount','wholesaler_minimum_bill_amount'):
        assert admin.put('/api/v1/admin/settings/purchase-rewards',json={**result,field:'-1'}).status_code==422
        assert admin.put('/api/v1/admin/settings/purchase-rewards',json={**result,field:'0.001'}).status_code==422
