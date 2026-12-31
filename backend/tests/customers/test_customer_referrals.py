from conftest import login
from test_saved_addresses import customer as online_customer


def test_referral_is_saved_loaded_preserved_and_removed():
    client=login('cashier@gmail.com');endpoint='/api/v1/pos/customers/prepare'
    ref={'branch_id':1,'customer_mobile':'9876543210','customer_name':'REFERRER'}
    assert client.post(endpoint,json=ref).status_code==200
    lookup=client.get('/api/v1/pos-customers/referrer',params={'mobile':ref['customer_mobile']})
    assert lookup.status_code==200 and lookup.json()=={'found':True,'name':'REFERRER'}
    buyer={'branch_id':1,'customer_mobile':'9876543211','customer_name':'BUYER','referred_by_mobile':ref['customer_mobile']}
    saved=client.post(endpoint,json=buyer)
    assert saved.status_code==200,saved.text
    assert saved.json()['referred_by_mobile']==ref['customer_mobile']
    assert client.get('/api/v1/pos-customers/lookup',params={'mobile':buyer['customer_mobile']}).json()['referred_by_mobile']==ref['customer_mobile']
    buyer.pop('referred_by_mobile')
    assert client.post(endpoint,json=buyer).json()['referred_by_mobile']==ref['customer_mobile']
    assert client.post(endpoint,json={**buyer,'referred_by_mobile':None}).json()['referred_by_mobile'] is None


def test_invalid_unknown_and_self_referrals_are_rejected():
    client=login('cashier@gmail.com');endpoint='/api/v1/pos/customers/prepare'
    buyer={'branch_id':1,'customer_mobile':'9876543211','customer_name':'BUYER'}
    for mobile in ('9876543211','987','invalid','9876543210'):
        response=client.post(endpoint,json={**buyer,'referred_by_mobile':mobile})
        assert response.status_code==422,response.text
    assert client.get('/api/v1/pos-customers/lookup',params={'mobile':buyer['customer_mobile']}).json()['found'] is False
    assert client.get('/api/v1/pos-customers/referrer',params={'mobile':buyer['customer_mobile']}).json()=={'found':False,'name':None}
    assert client.get('/api/v1/pos-customers/referrer',params={'mobile':'invalid'}).status_code==422


def test_online_customer_can_be_the_referrer():
    online_customer('9876543210')
    client=login('cashier@gmail.com')
    found=client.get('/api/v1/pos-customers/referrer',params={'mobile':'9876543210'})
    assert found.status_code==200 and found.json()['found'] is True and found.json()['name']
    response=client.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543211','customer_name':'BUYER','referred_by_mobile':'9876543210'})
    assert response.status_code==200,response.text
