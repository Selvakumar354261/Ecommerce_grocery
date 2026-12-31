from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import POSCustomer
from conftest import login
from test_saved_addresses import customer as online_customer


def test_new_pos_customer_is_visible_before_any_purchase_and_pages_are_complete():
    with SessionLocal.begin() as db:
        db.add_all([POSCustomer(mobile=str(9000000000+i),name=f'IMPORTED {i}',public_code=f'CUS-IMPORT-{i}') for i in range(520)])
    client=login('cashier@gmail.com');admin=login('admin@gmail.com')
    prepared=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'NEW BUYER'})
    assert prepared.status_code==200,prepared.text
    first=admin.get('/api/v1/admin/customer-directory')
    assert first.status_code==200,first.text
    data=first.json()
    assert data['total']==521 and len(data['items'])==50
    assert data['items'][0]['mobile']=='9876543210' and data['items'][0]['pos_purchases']==0
    found=admin.get('/api/v1/admin/customer-directory',params={'q':'9876543210'}).json()
    assert found['total']==1 and found['items'][0]['name']=='NEW BUYER'
    last=admin.get('/api/v1/admin/customer-directory',params={'page':11}).json()
    assert last['total']==521 and len(last['items'])==21
    assert set(x['mobile'] for x in data['items']).isdisjoint(x['mobile'] for x in last['items'])


def test_directory_merges_online_and_store_identity_and_searches_online_code():
    online_customer('9876543210')
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    initial=admin.get('/api/v1/admin/customer-directory',params={'q':'9876543210'})
    assert initial.status_code==200,initial.text
    row=initial.json()['items'][0]
    assert row['source']=='online'
    by_code=admin.get('/api/v1/admin/customer-directory',params={'q':row['public_code']})
    assert by_code.status_code==200 and by_code.json()['total']==1,by_code.text
    assert cashier.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210'}).status_code==200
    linked=admin.get('/api/v1/admin/customer-directory',params={'q':'9876543210'}).json()
    assert linked['total']==1 and linked['items'][0]['source']=='linked'
    assert admin.get('/api/v1/admin/customer-directory',params={'q':'%'}).json()['total']==0


def test_directory_permissions_and_pagination_validation():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    assert cashier.get('/api/v1/admin/customer-directory').status_code==403
    assert admin.get('/api/v1/admin/customer-directory',params={'page':0}).status_code==422
    assert admin.get('/api/v1/admin/customer-directory',params={'page_size':101}).status_code==422


def test_customer_detail_displays_saved_pricing_type():
    client=login('cashier@gmail.com');admin=login('admin@gmail.com')
    for kind in ('wholesaler','retailer'):
        saved=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'BUYER','customer_type':kind})
        assert saved.status_code==200,saved.text
        detail=admin.get('/api/v1/admin/customers/9876543210')
        assert detail.status_code==200 and detail.json()['customer_type']==kind,detail.text
        listing=admin.get('/api/v1/admin/customer-directory',params={'q':'9876543210'})
        assert listing.status_code==200 and listing.json()['items'][0]['customer_type']==kind,listing.text
