from conftest import login
from test_saved_addresses import customer as online_customer


def prepare(client,mobile,name,referrer=None):
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':mobile,'customer_name':name,'referred_by_mobile':referrer})
    assert response.status_code==200,response.text


def test_directory_and_details_show_both_referral_directions():
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    prepare(cashier,'9876543210','REFERRER')
    prepare(cashier,'9876543211','BUYER','9876543210')
    prepare(cashier,'9876543212','THIRD CUSTOMER','9876543211')
    rows=admin.get('/api/v1/admin/customer-directory',params={'q':'987654321'}).json()['items']
    by_mobile={r['mobile']:r for r in rows}
    assert by_mobile['9876543210']['referred_by'] is None
    assert by_mobile['9876543210']['referring_count']==1
    assert by_mobile['9876543211']['referred_by']=={'mobile':'9876543210','name':'REFERRER'}
    assert by_mobile['9876543211']['referring_count']==1
    detail=admin.get('/api/v1/admin/customers/9876543211').json()
    assert detail['referred_by']=={'mobile':'9876543210','name':'REFERRER'}
    assert len(detail['referring_customers'])==1 and detail['referring_customers'][0]['mobile']=='9876543212'
    assert detail['referring_customers'][0]['name']=='THIRD CUSTOMER'


def test_online_referrer_is_displayed_and_removed_referrals_update_counts():
    online_customer('9876543210')
    admin=login('admin@gmail.com');cashier=login('cashier@gmail.com')
    prepare(cashier,'9876543211','BUYER','9876543210')
    rows=admin.get('/api/v1/admin/customer-directory',params={'q':'987654321'}).json()['items']
    by_mobile={r['mobile']:r for r in rows}
    assert by_mobile['9876543211']['referred_by']['name']==by_mobile['9876543210']['name'].upper()
    detail=admin.get('/api/v1/admin/customers/9876543210').json()
    assert detail['source']=='online' and detail['referring_count']==1
    prepare(cashier,'9876543211','BUYER')
    detail=admin.get('/api/v1/admin/customers/9876543210').json()
    assert detail['referring_count']==0 and detail['referring_customers']==[]
