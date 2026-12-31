from conftest import login


def test_customer_first_lookup_scan_and_identity_validation():
    client=login('cashier@gmail.com')
    endpoint='/api/v1/pos/customers/prepare'
    details={'branch_id':1,'customer_mobile':'9876543210','customer_name':'new buyer'}
    assert client.get('/api/v1/pos/scan',params={'branch_id':1,'code':'RICE-1KG'}).status_code==422
    missing={**details};missing.pop('customer_name')
    assert client.post(endpoint,json=missing).status_code==422
    response=client.post(endpoint,json=details)
    assert response.status_code==200,response.text
    customer=response.json()
    assert customer['name']=='NEW BUYER'
    repeated=client.post(endpoint,json={**details,'customer_name':'different name'})
    assert repeated.status_code==200 and repeated.json()==customer
    scan=client.get('/api/v1/pos/scan',params={'branch_id':1,'code':'RICE-1KG','customer_id':customer['customer_id']})
    assert scan.status_code==200,scan.text
    assert client.get('/api/v1/pos/scan',params={'branch_id':1,'code':'RICE-1KG','customer_id':999999}).status_code==422
    sale=client.post('/api/v1/sales',json={**details,'customer_id':customer['customer_id']+1,'items':[{'variant_id':scan.json()['variant_id'],'quantity':1}],'payment_method':'upi'},headers={'Idempotency-Key':'wrong-customer'})
    assert sale.status_code==422,sale.text


def test_customer_preparation_requires_shift_and_branch_scope():
    client=login('cashier@gmail.com')
    details={'branch_id':2,'customer_mobile':'9876543210','customer_name':'Buyer'}
    assert client.post('/api/v1/pos/customers/prepare',json=details).status_code==403
    from app.core.db import SessionLocal
    from app.models import Shift
    from app.core.services import now
    from sqlalchemy import select
    with SessionLocal.begin() as db:
        for shift in db.scalars(select(Shift).where(Shift.closed_at==None)):shift.closed_at=now()
    details['branch_id']=1
    assert client.post('/api/v1/pos/customers/prepare',json=details).status_code==409


def test_optional_address_is_saved_fetched_updated_and_cleared():
    client=login('cashier@gmail.com')
    endpoint='/api/v1/pos/customers/prepare'
    details={'branch_id':1,'customer_mobile':'9876543210','customer_name':'Buyer'}
    initial=client.post(endpoint,json=details)
    assert initial.status_code==200 and initial.json()['address'] is None
    saved=client.post(endpoint,json={**details,'customer_address':'  12 Market Road  '})
    assert saved.status_code==200 and saved.json()['address']=='12 Market Road'
    lookup=client.get('/api/v1/pos-customers/lookup',params={'mobile':details['customer_mobile']})
    assert lookup.json()['address']=='12 Market Road'
    assert client.post(endpoint,json=details).json()['address']=='12 Market Road'
    assert client.post(endpoint,json={**details,'customer_address':'x'*1001}).status_code==422
    cleared=client.post(endpoint,json={**details,'customer_address':'   '})
    assert cleared.status_code==200 and cleared.json()['address'] is None


def test_ration_card_is_optional_preserved_and_editable():
    client=login('cashier@gmail.com')
    endpoint='/api/v1/pos/customers/prepare'
    details={'branch_id':1,'customer_mobile':'9876543210','customer_name':'Buyer'}
    assert client.post(endpoint,json=details).json()['ration_card_number'] is None
    saved=client.post(endpoint,json={**details,'ration_card_number':'  001234567890  '})
    assert saved.status_code==200 and saved.json()['ration_card_number']=='001234567890'
    assert client.get('/api/v1/pos-customers/lookup',params={'mobile':details['customer_mobile']}).json()['ration_card_number']=='001234567890'
    assert client.post(endpoint,json=details).json()['ration_card_number']=='001234567890'
    assert client.post(endpoint,json={**details,'ration_card_number':'x'*51}).status_code==422
    assert client.post(endpoint,json={**details,'ration_card_number':'NEW-123'}).json()['ration_card_number']=='NEW123'
    assert client.post(endpoint,json={**details,'ration_card_number':'  '}).json()['ration_card_number'] is None
