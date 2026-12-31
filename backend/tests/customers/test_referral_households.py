from decimal import Decimal
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import POSCustomer,ReferralRewardEntry
from conftest import login
from test_referral_rewards import setup,sale,wallet,REF,BUYER,configure


def test_rewards_need_both_cards_but_normal_purchases_still_work():
    admin,client=setup()
    for mobile in (REF,BUYER):
        with SessionLocal.begin() as db:
            customer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==mobile));old=customer.ration_card_number;customer.ration_card_number=None
        response=sale(client)
        assert response.status_code==201,response.text
        assert wallet(client)==0
        with SessionLocal.begin() as db:db.scalar(select(POSCustomer).where(POSCustomer.mobile==mobile)).ration_card_number=old
    assert sale(client).status_code==201 and wallet(client)==10


def test_normalized_duplicates_are_rejected_and_legacy_shared_cards_cannot_earn():
    admin,client=setup()
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':BUYER,'customer_name':'BUYER','ration_card_number':' rc-'+REF[:5]+' '+REF[5:]})
    assert response.status_code==409,response.text
    with SessionLocal.begin() as db:
        db.scalar(select(POSCustomer).where(POSCustomer.mobile==BUYER)).ration_card_number=' rc-'+REF+' '
    confirmed=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':BUYER,'customer_name':'BUYER','ration_card_number':'RC'+REF})
    assert confirmed.status_code==200 and not confirmed.json()['referral_eligibility']['eligible']
    assert sale(client).status_code==201 and wallet(client)==0


def test_other_customer_duplicate_card_blocks_rewards_and_new_mobile_cannot_claim_card():
    admin,client=setup()
    with SessionLocal.begin() as db:
        buyer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==BUYER))
        db.add(POSCustomer(mobile='9876543212',name='FAMILY',public_code='CUS-FAMILY',ration_card_number=buyer.ration_card_number))
    assert sale(client).status_code==201 and wallet(client)==0
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543213','customer_name':'FAMILY','ration_card_number':'RC'+BUYER})
    assert response.status_code==409,response.text


def test_earned_card_cannot_change_and_historical_wallet_can_be_spent():
    admin,client=setup();configure(admin,eligible_purchases=1)
    assert sale(client).status_code==201 and wallet(client)==10
    for mobile in (REF,BUYER):
        for value in ('NEWCARD',''):
            response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':mobile,'customer_name':'CUSTOMER','ration_card_number':value})
            assert response.status_code==409,response.text
    assert sale(client).status_code==201 and wallet(client)==10
    with SessionLocal.begin() as db:
        db.scalar(select(POSCustomer).where(POSCustomer.mobile==REF)).ration_card_number=None
    assert sale(client,REF,reward_discount='5').status_code==201
    assert wallet(client)==5


def test_reward_ledger_snapshots_household_and_prepare_explains_eligibility():
    admin,client=setup()
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':BUYER,'customer_name':'CUSTOMER'})
    assert response.status_code==200 and response.json()['referral_eligibility']['eligible']
    assert sale(client).status_code==201
    with SessionLocal() as db:
        reward=db.scalar(select(ReferralRewardEntry).where(ReferralRewardEntry.kind=='earn'))
        assert reward.details['buyer_ration_key']=='RC'+BUYER
        assert reward.details['referrer_ration_key']=='RC'+REF


def test_household_purchase_limit_survives_mobile_identity_replacement():
    admin,client=setup();configure(admin,eligible_purchases=1)
    assert sale(client).status_code==201 and wallet(client)==10
    # Simulate a later administrative identity correction, not an allowed POS edit.
    with SessionLocal.begin() as db:
        original=db.scalar(select(POSCustomer).where(POSCustomer.mobile==BUYER))
        original.ration_card_number=None
        db.add(POSCustomer(mobile='9876543214',name='SAME FAMILY',public_code='CUS-FAMILY-NEW',ration_card_number='RC'+BUYER,referred_by_mobile=REF))
    response=sale(client,'9876543214')
    assert response.status_code==201,response.text
    assert wallet(client)==10


def test_concurrent_registration_cannot_claim_same_card_twice():
    first=login('cashier@gmail.com');second=login('manager@gmail.com')
    def register(pair):
        client,mobile=pair
        return client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':mobile,'customer_name':'FAMILY','ration_card_number':'FAMILY-123'}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(register,[(first,'9876543215'),(second,'9876543216')]))
    assert sorted(results)==[200,409]
