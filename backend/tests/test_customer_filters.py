from test_referral_rewards import setup,prepare,sale,REF,BUYER
from test_saved_addresses import customer as online_customer


def matches(admin,**filters):
    response=admin.get('/api/v1/admin/customer-directory',params=filters)
    assert response.status_code==200,response.text
    data=response.json()
    assert data['total']==len(data['items'])
    return {row['mobile'] for row in data['items']}


def test_type_source_referral_and_reward_filters_work_together():
    admin,client=setup()
    prepare(client,BUYER,customer_type='wholesaler')
    assert sale(client).status_code==201
    online_customer(REF)  # Linked online + store, still one customer.
    online_customer('9876543212')  # Online-only customer.
    assert matches(admin,customer_type='wholesaler')=={BUYER}
    assert matches(admin,customer_type='retailer')=={REF,'9876543212'}
    assert matches(admin,source='store')=={BUYER}
    assert matches(admin,source='online')=={'9876543212'}
    assert matches(admin,source='linked')=={REF}
    assert matches(admin,referral='referred')=={BUYER}
    assert matches(admin,referral='not_referred')=={REF,'9876543212'}
    assert matches(admin,referral='referring')=={REF}
    assert matches(admin,referral='not_referring')=={BUYER,'9876543212'}
    assert matches(admin,rewards='available')=={REF}
    assert matches(admin,rewards='none')=={BUYER,'9876543212'}
    assert matches(admin,rewards='adjustment')==set()
    assert matches(admin,customer_type='retailer',source='linked',referral='referring',rewards='available',q=REF)=={REF}
    assert matches(admin,customer_type='wholesaler',source='online')==set()


def test_filter_validation_scope_and_pagination_counts():
    admin,client=setup()
    assert client.get('/api/v1/admin/customer-directory',params={'rewards':'available'}).status_code==403
    for field in ('customer_type','source','referral','rewards'):
        assert admin.get('/api/v1/admin/customer-directory',params={field:'invalid'}).status_code==422
    first=admin.get('/api/v1/admin/customer-directory',params={'customer_type':'retailer','page_size':1}).json()
    second=admin.get('/api/v1/admin/customer-directory',params={'customer_type':'retailer','page_size':1,'page':2}).json()
    assert first['total']==second['total']==2
    assert first['items'][0]['mobile']!=second['items'][0]['mobile']
