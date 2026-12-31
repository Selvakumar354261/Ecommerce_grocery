from decimal import Decimal
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import ReferralRewardEntry,SaleItem,Variant
from test_referral_rewards import setup,configure,sale,wallet,REF,BUYER
from conftest import login


def test_minimum_is_inclusive_per_bill_and_small_bills_do_not_consume_limit():
    admin,client=setup();configure(admin,minimum_bill_amount='500',eligible_purchases=1)
    for _ in range(2):assert sale(client,qty=3).status_code==201
    assert wallet(client)==0
    assert sale(client,qty=5).status_code==201 and wallet(client)==50
    assert sale(client,qty=6).status_code==201 and wallet(client)==50
    with SessionLocal() as db:
        earned=db.scalar(select(ReferralRewardEntry).where(ReferralRewardEntry.kind=='earn'))
        assert Decimal(earned.details['minimum_bill_amount'])==500
        assert earned.details['eligible_purchase']==1


def test_minimum_uses_net_bill_after_quantity_prices_and_rewards():
    admin,client=setup();configure(admin,minimum_bill_amount='500')
    with SessionLocal.begin() as db:
        db.get(Variant,1).retail_price_slabs=[{'from_qty':'5','price':'90'}]
    assert sale(client,qty=5).status_code==201 and wallet(client)==0
    with SessionLocal.begin() as db:db.get(Variant,1).retail_price_slabs=[]
    assert sale(client,qty=10).status_code==201 and wallet(client)==100
    # Give the referrer their own, independently ration-card registered referrer.
    from test_referral_rewards import prepare
    other='9876543212'
    prepare(client,other)
    prepare(client,REF,referred_by_mobile=other)
    response=sale(client,REF,qty=5,reward_discount='1')
    assert response.status_code==201,response.text
    assert wallet(client,other)==0


def test_configuration_is_dynamic_validated_admin_only_and_preserves_omitted_minimum():
    admin,client=setup();configure(admin,minimum_bill_amount='500')
    assert sale(client,qty=4).status_code==201 and wallet(client)==0
    configure(admin,minimum_bill_amount='300')
    assert sale(client,qty=4).status_code==201 and wallet(client)==40
    configure(admin,retailer_percentage='20')
    assert Decimal(admin.get('/api/v1/admin/settings/referral-rewards').json()['minimum_bill_amount'])==300
    for invalid in ('-1','0.001','1000000001'):
        assert admin.put('/api/v1/admin/settings/referral-rewards',json={'minimum_bill_amount':invalid}).status_code==422
    assert client.put('/api/v1/admin/settings/referral-rewards',json={'minimum_bill_amount':'0'}).status_code==403


def test_return_below_original_threshold_reverses_reward_not_new_setting():
    admin,client=setup();configure(admin,minimum_bill_amount='500')
    bought=sale(client,qty=5);assert bought.status_code==201 and wallet(client)==50
    configure(admin,minimum_bill_amount='0')
    with SessionLocal() as db:item=db.scalar(select(SaleItem).where(SaleItem.sale_id==bought.json()['id']));ident=item.id
    manager=login('manager@gmail.com')
    response=manager.post(f"/api/v1/sales/{bought.json()['id']}/return-exchange",json={'returns':[{'item_id':ident,'quantity':1,'condition':'sellable'}],'replacements':[],'settlement_method':'cash','reason':'Return one item'},headers={'Idempotency-Key':'minimum-return'})
    assert response.status_code==200,response.text
    assert wallet(client)==0
