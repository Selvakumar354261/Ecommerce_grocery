from decimal import Decimal
from sqlalchemy import select,func
from app.core.db import SessionLocal
from app.models import Audit,Order,OrderEvent,User,POSCustomer,ReferralRewardEntry,Sale,SaleItem
from conftest import login


def test_workspace_list_envelopes_and_legacy_array_compatibility():
    admin=login('admin@gmail.com')
    for endpoint in ('/inventory','/movements','/sales','/online-sales','/return-exchanges','/transfers','/purchases','/admin/products','/admin/users','/admin/audit','/shifts','/stock-counts','/admin/offers','/orders','/delivery/management'):
        legacy=admin.get('/api/v1'+endpoint)
        assert legacy.status_code==200 and isinstance(legacy.json(),list),(endpoint,legacy.text)
        first=admin.get('/api/v1'+endpoint,params={'page':1,'page_size':2})
        assert first.status_code==200,(endpoint,first.text)
        data=first.json()
        assert len(data['items'])<=2 and data['page_size']==2 and data['page']==1 and data['total']>=len(data['items'])
        second=admin.get('/api/v1'+endpoint,params={'page':2,'page_size':2})
        assert second.status_code==200 and second.json()['total']==data['total']
        assert {r['id'] for r in data['items']}.isdisjoint(r['id'] for r in second.json()['items'])
        assert admin.get('/api/v1'+endpoint,params={'page':0}).status_code==422
        assert admin.get('/api/v1'+endpoint,params={'page_size':101}).status_code==422


def test_history_beyond_previous_caps_and_scope_enforcement():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    with SessionLocal.begin() as db:
        db.add_all([Audit(actor_id=1,action='pagination.test',reference=str(i),details={}) for i in range(245)])
        total=db.scalar(select(func.count()).select_from(Audit))
    response=admin.get('/api/v1/admin/audit',params={'page':3,'page_size':100})
    assert response.status_code==200 and response.json()['total']==total and len(response.json()['items'])==total-200,response.text
    assert cashier.get('/api/v1/admin/audit',params={'page':1}).status_code==403
    assert cashier.get('/api/v1/inventory',params={'branch_id':2,'page':1}).status_code==403


def test_order_filters_and_badge_counts_cover_all_pages():
    admin=login('admin@gmail.com')
    with SessionLocal.begin() as db:
        uid=db.scalar(select(User.id).where(User.role=='customer'))
        aid=db.scalar(select(User.id).where(User.role=='admin'))
        for i in range(30):
            order=Order(branch_id=1,user_id=uid,method='pickup',address='',phone='9876543210',subtotal=100,total=100,pickup_code='123456',status='completed' if i<20 else 'cancelled')
            db.add(order);db.flush()
            if i>=20:db.add(OrderEvent(order_id=order.id,status='rejected' if i<25 else 'cancelled',actor_id=aid if i<25 else uid,note='Test status'))
    result=admin.get('/api/v1/orders',params={'page':1,'page_size':2,'status':'rejected'})
    assert result.status_code==200,result.text
    data=result.json()
    assert data['total']==5 and len(data['items'])==2 and all(x['display_status']=='rejected' for x in data['items'])
    assert data['counts']['all']==30 and data['counts']['completed']==20 and data['counts']['cancelled']==5 and data['counts']['rejected']==5


def test_inventory_filters_are_applied_before_pagination():
    admin=login('admin@gmail.com')
    full=admin.get('/api/v1/inventory',params={'search':'Rice','branch_id':1}).json()
    page=admin.get('/api/v1/inventory',params={'search':'Rice','branch_id':1,'page':1,'page_size':1})
    assert page.status_code==200,page.text
    assert page.json()['total']==len(full) and len(page.json()['items'])==min(1,len(full))


def test_customer_history_pages_are_not_truncated_and_header_is_lightweight():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    c=cashier.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'BUYER'}).json()
    sold=cashier.post('/api/v1/sales',json={'branch_id':1,'customer_mobile':'9876543210','items':[{'variant_id':1,'quantity':1}],'payment_method':'upi'},headers={'Idempotency-Key':'history-base'})
    assert sold.status_code==201,sold.text
    with SessionLocal.begin() as db:
        db.add_all([ReferralRewardEntry(mobile='9876543210',sale_id=sold.json()['id'],buyer_id=c['customer_id'],kind='earn',amount=1,operation_key=f'history:{i}',details={}) for i in range(205)])
    page=admin.get('/api/v1/admin/customers/9876543210/history/rewards',params={'page':3,'page_size':100})
    assert page.status_code==200 and page.json()['total']==205 and len(page.json()['items'])==5,page.text
    header=admin.get('/api/v1/admin/customers/9876543210',params={'include_history':'false'}).json()
    assert header['rewards_history']==[] and header['sales']==[] and Decimal(header['reward_available'])==205
    assert cashier.get('/api/v1/admin/customers/9876543210/history/rewards').status_code==403
    assert admin.get('/api/v1/admin/customers/9876543210/history/invalid').status_code==422


def test_open_shift_state_is_independent_of_history_page():
    cashier=login('cashier@gmail.com')
    state=cashier.get('/api/v1/shifts/open-state',params={'branch_id':1})
    assert state.status_code==200 and state.json()['open'] is True
    empty=cashier.get('/api/v1/shifts',params={'branch_id':1,'page':100,'page_size':1})
    assert empty.status_code==200 and empty.json()['items']==[]
    assert cashier.get('/api/v1/shifts/open-state',params={'branch_id':1}).json()['open'] is True
