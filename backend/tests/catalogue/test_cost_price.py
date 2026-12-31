from decimal import Decimal
from uuid import uuid4
from sqlalchemy import select,update
from app.core.db import SessionLocal
from app.main import app
from app.models import Audit,Product,Variant
from app.catalogue.cost_prices import HEADERS as COST_HEADERS
from app.inventory.stock_import import workbook
from app.importers.xlsx_import import HEADERS,product_rows
from fastapi.testclient import TestClient
from conftest import login
from test_selling_units import setup_units

API='/api/v1/admin/'
COSTS=API+'cost-prices'


def ready():
    setup_units()
    with SessionLocal.begin() as db:db.execute(update(Variant).values(wholesale_price=Variant.price))
    return login()


def cost(ident=1):
    with SessionLocal() as db:return db.get(Variant,ident).cost_price


def product(client,variant=1):
    return next(p for p in client.get(API+'products').json() if any(v['id']==variant for v in p['variants']))


def sheet(client,new,**params):
    """The downloaded file with new_cost_price filled in for some SKUs."""
    rows=product_rows(client.get(COSTS+'/template',params=params).content,COST_HEADERS,'Cost prices',5000)
    return workbook([[new.get(r['sku'],'') if h=='new_cost_price' else r[h] for h in COST_HEADERS] for r in rows],COST_HEADERS,'Cost prices',(4,5,6,7))


def confirm(client,items):
    return client.post(COSTS+'/import',json={'items':[{k:x[k] for k in ('variant_id','expected','cost_price')} for x in items]},headers={'Idempotency-Key':str(uuid4())})


def test_cost_is_saved_changed_and_kept_when_an_older_page_leaves_it_out():
    admin=ready();url=API+'variants/1/price'
    assert cost() is None
    assert admin.patch(url,json={'price':'90','wholesale_price':'85','cost_price':'61.25'}).status_code==200
    assert cost()==Decimal('61.25')
    assert admin.patch(url,json={'price':'91'}).status_code==200 and cost()==Decimal('61.25')
    p=product(admin);assert next(v for v in p['variants'] if v['id']==1)['cost_price']=='61.25'
    body={k:p[k] for k in ('name','category','description','tone')}
    fields=('id','sku','label','unit','price','wholesale_price','min_qty','step','max_qty')
    options=[{k:v[k] for k in fields} for v in p['variants']]
    assert admin.put(API+f"products/{p['id']}",json={**body,'variants':options}).status_code==200
    assert cost()==Decimal('61.25')
    options=[{**v,'cost_price':'70' if v['id']==1 else None} for v in options]
    assert admin.put(API+f"products/{p['id']}",json={**body,'variants':options}).status_code==200
    assert cost()==70
    assert admin.patch(url,json={'price':'91','cost_price':None}).status_code==200 and cost() is None
    for wrong in ('0','-1','1.234','1000001'):assert admin.patch(url,json={'price':'91','cost_price':wrong}).status_code==422
    with SessionLocal() as db:
        history=[(a.details['before'],a.details['after']) for a in db.scalars(select(Audit).where(Audit.action=='cost_price.change').order_by(Audit.id))]
    assert history==[(None,'61.25'),('61.25','70'),('70.00',None)]


def test_new_product_with_and_without_a_cost():
    admin=ready();option={'sku':'COST-1','label':'1 kg','unit':'pack','price':'50','wholesale_price':'45','cost_price':'38.5'}
    made=admin.post(API+'products',json={'name':'Costed rice','category':'Rice','variants':[option,{**option,'sku':'COST-2','cost_price':None}]})
    assert made.status_code==200,made.text
    with SessionLocal() as db:assert dict(db.execute(select(Variant.sku,Variant.cost_price).where(Variant.sku.like('COST-%'))).all())=={'COST-1':Decimal('38.50'),'COST-2':None}


def test_receiving_a_purchase_makes_its_price_the_cost():
    admin=ready();key=lambda:{'Idempotency-Key':str(uuid4())}
    ident=admin.post('/api/v1/purchases',json={'supplier_id':1,'branch_id':1,'variant_id':1,'quantity':'5','unit_cost':'60'},headers=key()).json()['id']
    assert cost() is None
    assert admin.post(f'/api/v1/purchases/{ident}/receive',json={'quantity':'5','unit_cost':'62.40'},headers=key()).status_code==200
    assert cost()==Decimal('62.40')


def test_only_administrators_ever_see_it():
    ready()
    with SessionLocal.begin() as db:db.execute(update(Variant).values(cost_price=Decimal('43.21')))
    clients=[TestClient(app),login('customer@gmail.com'),login('cashier@gmail.com'),login('manager@gmail.com'),login('inventory@gmail.com')]
    paths=[p for p,item in app.openapi()['paths'].items() if 'get' in item]
    opened=0
    for client in clients:
        for path in paths:
            for part in ('variant_id','product_id','branch_id','ident','user_id','order_id'):path=path.replace('{'+part+'}','1')
            r=client.get(path,params={'branch_id':1})
            opened+=r.status_code==200
            assert 'cost_price' not in r.text and '43.21' not in r.text,path
        for path in ('','/template'):assert client.get(COSTS+path).status_code in (401,403)
    assert opened>40


def test_excel_fills_in_many_costs_after_a_preview():
    admin=ready()
    with SessionLocal() as db:skus=list(db.scalars(select(Variant.sku).order_by(Variant.id).limit(3)))
    total=admin.get(COSTS).json();assert total['known']==0 and total['total']>3
    file=sheet(admin,{skus[0]:'40.5',skus[1]:'39.990000000000002',skus[2]:'999999'})
    shown=admin.post(COSTS+'/preview',content=file);assert shown.status_code==200,shown.text
    items={x['sku']:x for x in shown.json()['items']}
    assert items[skus[1]]['cost_price']=='39.99' and items[skus[2]]['below_cost'] and not items[skus[0]]['below_cost']
    assert admin.get(COSTS).json()['known']==0
    assert confirm(admin,shown.json()['items']).json()=={'changed':3}
    assert admin.get(COSTS).json()['known']==3
    assert not set(skus)&{r['sku'] for r in product_rows(admin.get(COSTS+'/template',params={'missing':True}).content,COST_HEADERS,'Cost prices',5000)}
    assert confirm(admin,shown.json()['items']).status_code==409
    again=admin.post(COSTS+'/preview',content=sheet(admin,{skus[0]:'40.50',skus[1]:'41'})).json()
    assert again['same']==1 and [x['expected'] for x in again['items']]==['39.99']


def test_excel_problems_are_named_and_nothing_is_saved():
    admin=ready()
    with SessionLocal() as db:skus=list(db.scalars(select(Variant.sku).order_by(Variant.id).limit(3)))
    r=admin.post(COSTS+'/preview',content=sheet(admin,{skus[0]:'abc',skus[1]:'0',skus[2]:'1.234'}))
    assert r.status_code==422 and r.json()['detail'].count('Row ')==3
    assert admin.post(COSTS+'/preview',content=sheet(admin,{})).status_code==422
    assert admin.post(COSTS+'/preview',content=b'nothing').status_code==422
    line=['NO-SUCH','','','','','','','5']
    assert 'was not found' in admin.post(COSTS+'/preview',content=workbook([line],COST_HEADERS,'Cost prices',())).json()['detail']


def test_product_import_reads_the_cost_and_still_takes_older_files():
    admin=ready()
    def line(n,**more):
        r=dict.fromkeys(HEADERS,'')|dict(product_name=f'Imported {n}',category='Rice',tone='sage',sku=f'IMP-{n}',option_label='1 kg',unit='pack',retail_price='50',wholesale_price='45',min_qty='1',step='1',max_qty='10')|more
        return [r[h] for h in HEADERS]
    send=lambda rows,headers:admin.post(API+'products/bulk-import',content=workbook(rows,headers,'Products',()))
    assert HEADERS[-1]=='cost_price'
    r=send([line(1,cost_price='31.20'),line(2)],HEADERS);assert r.status_code==200,r.text
    r=send([line(3)[:-1]],HEADERS[:-1]);assert r.status_code==200,r.text
    assert send([line(4,cost_price='-3')],HEADERS).status_code==422
    assert send([line(5)[:-2]],HEADERS[:-2]).status_code==422
    with SessionLocal() as db:assert dict(db.execute(select(Variant.sku,Variant.cost_price).where(Variant.sku.like('IMP-%'))).all())=={'IMP-1':Decimal('31.20'),'IMP-2':None,'IMP-3':None}
    rows=product_rows(admin.get(API+'products/export').content,HEADERS)
    assert next(x for x in rows if x['sku']=='IMP-1')['cost_price']=='31.20'
