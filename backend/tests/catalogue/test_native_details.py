from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models.master_models import MasterCompany, MasterLedger, MasterStockItem, MasterTaxDetail, MasterUnit
from app.models import POSCustomer, Product, Stock, User, Variant
from conftest import login
from test_saved_addresses import customer


def product_body(sku='NATIVE-TEST'):
    return {'name':'Native rice','category':'Rice','description':'','tone':'sage','variants':[
        {'sku':sku,'label':'26 kg bag','unit':'pack','price':'1200','wholesale_price':'1100','min_qty':'1','step':'1','max_qty':'100',
         'details':{'base_unit':'pack','unit_decimal_places':0,'alternate_unit':'kg','conversion_factor':'26',
                    'aliases':['Ponni'],'hsn_code':'1006','tax_effective_from':'2023-04-01'}}]}


def test_product_existing_form_atomic_round_trip_and_private_metadata():
    admin=login('admin@gmail.com')
    response=admin.post('/api/v1/admin/products',json=product_body())
    assert response.status_code==200,response.text
    ident=response.json()['id']
    with SessionLocal() as db:
        variant=db.scalar(select(Variant).where(Variant.product_id==ident))
        variant_id=variant.id
        assert db.scalar(select(func.count()).select_from(MasterCompany))==1
        assert db.scalar(select(Stock.on_hand).where(Stock.variant_id==variant_id).limit(1))==0
    read=admin.get(f'/api/v1/admin/products/{ident}/details')
    assert read.status_code==200,read.text
    details=read.json()[str(variant_id)]
    assert details['base_unit']=='pack' and details['conversion_factor']=='26.00000000'
    assert details['conversion_denominator']=='1.00000000'
    assert details['hsn_code']=='1006'
    body=product_body();body['variants'][0].update(id=variant_id,details=details)
    body['name']='Updated native rice'
    assert admin.put(f'/api/v1/admin/products/{ident}',json=body).status_code==200
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(MasterStockItem))==1
        assert db.scalar(select(func.count()).select_from(MasterTaxDetail))==1
    # An invalid additional field rolls back the basic product change too.
    body['name']='Must roll back';body['variants'][0]['details']['base_unit']='bag'
    failed=admin.put(f'/api/v1/admin/products/{ident}',json=body)
    assert failed.status_code==422,failed.text
    with SessionLocal() as db: assert db.get(Product,ident).name=='Updated native rice'
    public=customer('9876543210')
    assert public.get(f'/api/v1/admin/products/{ident}/details').status_code==403
    catalogue=public.get('/api/v1/catalogue').json()
    assert 'details' not in next(p for p in catalogue if p['id']==ident)['variants'][0]


def test_supplier_existing_form_create_edit_without_company_setup():
    admin=login('admin@gmail.com')
    body={'name':'Supplier','phone':'123','address':'Billing address','details':{
        'address':'Billing address','gstin':'Reference GSTIN','credit_limit':'5000','credit_days':30}}
    created=admin.post('/api/v1/suppliers',json=body)
    assert created.status_code==200,created.text
    ident=created.json()['id']
    details=admin.get(f'/api/v1/admin/suppliers/{ident}').json()
    assert details['details']['credit_days']==30
    body.update(name='Updated supplier');body['details']['credit_days']=45
    assert admin.put(f'/api/v1/admin/suppliers/{ident}',json=body).status_code==200
    assert admin.get(f'/api/v1/admin/suppliers/{ident}').json()['details']['credit_days']==45
    with SessionLocal() as db: assert db.scalar(select(func.count()).select_from(MasterLedger))==1


def test_stock_unit_is_derived_on_backend_without_duplicate_input():
    admin=login('admin@gmail.com')
    body=product_body('UNIFIED-UNIT')
    del body['variants'][0]['details']['base_unit']
    body['variants'][0]['details']['unit_decimal_places']=6  # Cannot alter operational precision.
    created=admin.post('/api/v1/admin/products',json=body)
    assert created.status_code==200,created.text
    ident=created.json()['id']
    fields=admin.get(f'/api/v1/admin/products/{ident}/details').json()
    variant_id=int(next(iter(fields)))
    assert fields[str(variant_id)]['base_unit']=='pack'
    assert fields[str(variant_id)]['unit_decimal_places']==0
    with SessionLocal() as db:
        item=db.scalar(select(MasterStockItem).where(MasterStockItem.variant_id==variant_id))
        assert db.get(MasterUnit,item.base_unit_id).symbol=='pack'
    # Older clients that omit details still preserve/update linked units safely.
    body['variants'][0].update(id=variant_id,unit='piece')
    del body['variants'][0]['details']
    assert admin.put(f'/api/v1/admin/products/{ident}',json=body).status_code==200
    with SessionLocal() as db:
        item=db.scalar(select(MasterStockItem).where(MasterStockItem.variant_id==variant_id))
        assert db.get(MasterUnit,item.base_unit_id).symbol=='piece'
    body['variants'][0]['details']={'alternate_unit':'piece','conversion_factor':'1'}
    assert admin.put(f'/api/v1/admin/products/{ident}',json=body).status_code==422


def test_online_customer_fields_do_not_create_pos_customer_or_change_login():
    admin=login('admin@gmail.com'); shopper=customer('9876543210')
    with SessionLocal() as db:
        count=db.scalar(select(func.count()).select_from(POSCustomer))
        before=db.scalar(select(User).where(User.phone=='9876543210'))
        account_id, login_email=before.id,before.email
    path='/api/v1/admin/customers/9876543210/business-details'
    assert admin.get(path).json() is None
    saved=admin.put(path,json={'address':'Billing address','email':'billing@example.com','credit_limit':'500','credit_days':10})
    assert saved.status_code==200,saved.text
    assert saved.json()['email']=='billing@example.com'
    assert shopper.put(path,json={'address':'Forbidden'}).status_code==403
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(POSCustomer))==count
        assert db.get(User,account_id).email==login_email
        assert db.scalar(select(MasterLedger.account_id))==account_id


def test_branch_location_saved_inside_branch_form_and_old_clients_preserve_details():
    admin=login('admin@gmail.com')
    branch=admin.get('/api/v1/branches').json()[0]
    body={k:branch[k] for k in ('name','address','latitude','longitude','radius_km','delivery_fee','hours','accepting_orders','active','delivery_slabs')}
    body['stock_location_name']='Main godown'
    response=admin.put(f"/api/v1/admin/branches/{branch['id']}",json=body)
    assert response.status_code==200,response.text
    path=f"/api/v1/admin/branches/{branch['id']}/details"
    assert admin.get(path).json()['stock_location_name']=='Main godown'
    del body['stock_location_name']
    assert admin.put(f"/api/v1/admin/branches/{branch['id']}",json=body).status_code==200
    assert admin.get(path).json()['stock_location_name']=='Main godown'
