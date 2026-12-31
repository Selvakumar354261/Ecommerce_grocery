from io import BytesIO
from zipfile import ZipFile
from decimal import Decimal
from sqlalchemy import select,func
from app.core.db import SessionLocal
from app.models import Product,Variant,Stock
from app.importers.xlsx_import import HEADERS,product_rows
from app.inventory.stock_import import workbook
from conftest import login
from test_selling_units import setup_units


def row(**changes):
    data=dict.fromkeys(HEADERS,'')
    data.update(product_name='Import modern rice',category='05 Kg Rice Bag',tone='sage',sku='000123456789',option_label='5 kg bag',unit='Box',retail_price='300',wholesale_price='275',min_qty='1',step='1',max_qty='100')
    data.update(changes)
    return [data[h] for h in HEADERS]


def send(client,rows):
    return client.post('/api/v1/admin/products/bulk-import',content=workbook(rows,HEADERS,'Products',()))


def test_latest_template_and_all_product_fields_round_trip():
    setup_units();admin=login('admin@gmail.com')
    template=admin.get('/api/v1/admin/products/import-template')
    assert template.status_code==200
    with ZipFile(BytesIO(template.content)) as z:
        assert len([n for n in z.namelist() if n.startswith('xl/worksheets/')])==3
        assert b'wholesale_price' in z.read('xl/worksheets/sheet1.xml')
        assert b'Box' in z.read('xl/worksheets/sheet3.xml')
    result=send(admin,[row(alternate_unit='kg',conversion_factor='5',aliases='Ponni, Rice',hsn_code='001006',taxability='exempt',tax_effective_from='2026-12-08',batch_enabled='TRUE',perishable='yes')])
    assert result.status_code==200,result.text
    with SessionLocal() as db:
        p=db.scalar(select(Product).where(Product.name=='Import modern rice'))
        v=db.scalar(select(Variant).where(Variant.product_id==p.id))
        assert v.wholesale_price==Decimal('275') and v.price==Decimal('300')
        assert v.unit=='Box' and v.sku=='000123456789'
        assert all(s.on_hand==0 for s in db.scalars(select(Stock).where(Stock.variant_id==v.id)))
        pid=p.id;vid=v.id
    details=admin.get(f'/api/v1/admin/products/{pid}/details').json()[str(vid)]
    assert details['hsn_code']=='001006' and details['batch_enabled'] and details['perishable']
    assert details['aliases']==['Ponni','Rice'] and details['conversion_factor']=='5.00000000'


def test_missing_wholesale_invalid_unit_flags_and_duplicates_are_atomic():
    setup_units();admin=login('admin@gmail.com')
    for bad in ({'wholesale_price':''},{'wholesale_price':'0'},{'unit':'box'},{'batch_enabled':'maybe'},{'alternate_unit':'kg'},{'unit':'bot','step':'0.5'}):
        response=send(admin,[row(),row(product_name='Invalid row',sku='BAD-ROW',**bad)])
        assert response.status_code==422,(bad,response.text)
        with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(Product).where(Product.name=='Import modern rice'))==0
    assert send(admin,[row(),row()]).status_code==422
    assert send(login('cashier@gmail.com'),[row()]).status_code==403


def test_repeated_selling_options_and_old_template_rejection():
    setup_units();admin=login('admin@gmail.com')
    result=send(admin,[row(),row(sku='SECOND-OPTION',option_label='10 kg bag',unit='Tin',retail_price='600',wholesale_price='550')])
    assert result.status_code==200,result.text
    assert result.json()=={'products_created':1,'variants_created':2}
    legacy=('product_name','category','description','tone','sku','option_label','unit','price','min_qty','step','max_qty')
    response=admin.post('/api/v1/admin/products/bulk-import',content=workbook([],legacy,'Products',()))
    assert response.status_code==422 and 'latest' in response.json()['detail']


def test_product_import_accepts_separate_quantity_slabs():
    setup_units();admin=login('admin@gmail.com')
    response=send(admin,[row(retail_price_slabs='[{"from_qty":"5","price":"280"}]',wholesale_price_slabs='[{"from_qty":"5","price":"250"}]')])
    assert response.status_code==200,response.text
    with SessionLocal() as db:
        v=db.scalar(select(Variant).where(Variant.sku=='000123456789'))
        assert v.retail_price_slabs[0]['price']=='280' and v.wholesale_price_slabs[0]['price']=='250'
