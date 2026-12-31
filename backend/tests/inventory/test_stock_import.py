from decimal import Decimal
from uuid import uuid4
from sqlalchemy import select,func
from app.core.db import SessionLocal
from app.models import Stock,Variant,Movement
from app.inventory.stock_import import workbook,HEADERS
from app.importers.xlsx_import import product_rows
from conftest import login


def entry():
    with SessionLocal() as db:
        s=db.scalar(select(Stock).where(Stock.branch_id==1).order_by(Stock.id))
        v=db.get(Variant,s.variant_id)
        return {'variant_id':v.id,'expected':str(s.on_hand),'quantity':str(s.on_hand+10)},v.sku,v.unit


def test_template_preview_atomic_import_and_retry():
    admin=login('admin@gmail.com');item,sku,unit=entry()
    template=admin.get('/api/v1/inventory/import-template?branch_id=1')
    assert template.status_code==200
    assert product_rows(template.content,HEADERS,'Stock',5000)
    payload=workbook([(1,sku,'Ignored display name','Option',unit,item['expected'],item['quantity'])])
    preview=admin.post('/api/v1/inventory/import-preview?branch_id=1',content=payload)
    assert preview.status_code==200,preview.text
    assert preview.json()['changed']==1
    with SessionLocal() as db:assert db.get(Stock,1).on_hand==Decimal(item['expected'])
    body={'branch_id':1,'reason':'Opening stock correction','items':[item]}
    headers={'Idempotency-Key':str(uuid4())}
    first=admin.post('/api/v1/inventory/bulk-import',json=body,headers=headers)
    assert first.status_code==200,first.text
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers=headers).json()==first.json()
    with SessionLocal() as db:
        assert db.get(Stock,1).on_hand==Decimal(item['quantity'])
        assert db.scalar(select(func.count()).select_from(Movement).where(Movement.reference=='bulk-import'))==1


def test_stale_duplicate_and_invalid_rows_do_not_write():
    admin=login('admin@gmail.com');item,sku,unit=entry()
    invalid={**item,'expected':'999999'}
    body={'branch_id':1,'reason':'Stock correction','items':[invalid]}
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==409
    body['items']=[item,item]
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==422
    payload=workbook([(1,sku,'Product','Option',unit,item['expected'],item['quantity']),(1,'MISSING','Product','Option',unit,0,5)])
    assert admin.post('/api/v1/inventory/import-preview?branch_id=1',content=payload).status_code==422
    with SessionLocal() as db:assert db.get(Stock,1).on_hand==Decimal(item['expected'])


def test_permissions_branch_units_and_reserved_stock():
    cashier=login('cashier@gmail.com')
    assert cashier.get('/api/v1/inventory/import-template?branch_id=1').status_code==403
    manager=login('manager@gmail.com')
    assert manager.get('/api/v1/inventory/import-template?branch_id=2').status_code==403
    admin=login('admin@gmail.com');item,sku,unit=entry()
    with SessionLocal.begin() as db:db.get(Stock,1).reserved=1
    item['quantity']='0'
    body={'branch_id':1,'reason':'Stock correction','items':[item]}
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==409
    item['quantity']='1.5'
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==422
    payload=workbook([(2,sku,'Product','Option',unit,item['expected'],5)])
    assert admin.post('/api/v1/inventory/import-preview?branch_id=1',content=payload).status_code==422


def test_atomic_failure_blank_rows_zero_and_decimal_units():
    admin=login('admin@gmail.com');item,sku,unit=entry()
    with SessionLocal() as db:
        second=db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id!=item['variant_id']).order_by(Stock.id))
        invalid={'variant_id':second.variant_id,'expected':'999999','quantity':'5'}
        measured=db.scalar(select(Stock).join(Variant,Stock.variant_id==Variant.id).where(Stock.branch_id==1,Variant.unit=='kg'))
        loose={'variant_id':measured.variant_id,'expected':str(measured.on_hand),'quantity':'12.125'}
    body={'branch_id':1,'reason':'Stock correction','items':[item,invalid]}
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==409
    with SessionLocal() as db:assert db.get(Stock,1).on_hand==Decimal(item['expected'])
    payload=workbook([(1,sku,'Product','Option',unit,item['expected'],''),(1,sku,'Product','Option',unit,item['expected'],0)])
    preview=admin.post('/api/v1/inventory/import-preview?branch_id=1',content=payload)
    assert preview.status_code==200 and len(preview.json()['items'])==1,preview.text
    assert preview.json()['items'][0]['quantity']=='0'
    body['items']=[loose]
    assert admin.post('/api/v1/inventory/bulk-import',json=body,headers={'Idempotency-Key':str(uuid4())}).status_code==200


def test_invalid_workbook_returns_validation_error():
    admin=login('admin@gmail.com')
    assert admin.post('/api/v1/inventory/import-preview?branch_id=1',content=b'not an excel file').status_code==422
