from decimal import Decimal
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import SaleItem
from conftest import login
from test_referral_rewards import setup,configure,sale,REF,BUYER


def test_directory_and_details_show_reward_balance_and_activity():
    admin,client=setup();configure(admin,retailer_percentage='20')
    assert sale(client,qty=10).status_code==201
    spent=sale(client,REF,reward_discount='50');assert spent.status_code==201
    directory=admin.get('/api/v1/admin/customer-directory',params={'q':REF})
    assert directory.status_code==200,directory.text
    row=directory.json()['items'][0]
    assert Decimal(row['reward_balance'])==150 and Decimal(row['reward_available'])==150
    detail=admin.get(f'/api/v1/admin/customers/{REF}')
    assert detail.status_code==200,detail.text
    data=detail.json()
    assert Decimal(data['rewards_earned'])==200 and Decimal(data['rewards_used'])==50
    assert Decimal(data['reward_available'])==150
    assert {entry['kind'] for entry in data['rewards_history']}=={'earn','redeem'}
    assert all(entry['receipt'].startswith('POS-') and entry['branch_name'] for entry in data['rewards_history'])
    buyer=admin.get(f'/api/v1/admin/customers/{BUYER}').json()
    assert Decimal(buyer['reward_available'])==0 and buyer['rewards_history']==[]
    assert client.get(f'/api/v1/admin/customers/{REF}').status_code==403


def test_return_restored_rewards_are_visible_without_double_counting():
    admin,client=setup();manager=login('manager@gmail.com')
    assert sale(client,qty=10).status_code==201
    spent=sale(client,REF,reward_discount='50');assert spent.status_code==201
    with SessionLocal() as db:item_id=db.scalar(select(SaleItem.id).where(SaleItem.sale_id==spent.json()['id']))
    returned=manager.post(f"/api/v1/sales/{spent.json()['id']}/returns",json={'item_id':item_id,'quantity':1,'condition':'sellable','reason':'Return discounted purchase'},headers={'Idempotency-Key':'view-restored-reward'})
    assert returned.status_code==200,returned.text
    data=admin.get(f'/api/v1/admin/customers/{REF}').json()
    assert Decimal(data['reward_available'])==100
    assert Decimal(data['rewards_earned'])==100 and Decimal(data['rewards_used'])==50 and Decimal(data['rewards_restored'])==50
    assert data['rewards_history'][0]['kind']=='return_credit'
