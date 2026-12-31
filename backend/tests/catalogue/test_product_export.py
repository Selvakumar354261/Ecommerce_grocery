from io import BytesIO
from zipfile import ZipFile
from sqlalchemy import select,update,func
from app.core.db import SessionLocal
from app.models import Product,Variant
from app.inventory.stock_import import column_name,workbook
from app.importers.xlsx_import import HEADERS,product_rows
from conftest import login
from test_selling_units import setup_units

URL='/api/v1/admin/products/'


def priced():
    setup_units()
    with SessionLocal.begin() as db:db.execute(update(Variant).values(wholesale_price=Variant.price))
    return login('admin@gmail.com')


def export(client,sheet='Products',**params):
    response=client.get(URL+'export',params=params)
    assert response.status_code==200,response.text
    return response.content,product_rows(response.content,HEADERS,sheet)


def test_exported_file_imports_again_with_nothing_lost():
    admin=priced()
    rich=dict.fromkeys(HEADERS,'')|dict(product_name='Rice <A> & B',category='05 Kg Rice Bag',description='Two\nlines',tone='gold',sku='000123',option_label='5 kg',unit='Box',retail_price='300.50',wholesale_price='275',min_qty='1',step='1',max_qty='100',alternate_unit='kg',conversion_factor='5',aliases='Ponni, அரிசி',hsn_code='001006',taxability='exempt',tax_effective_from='2026-12-08',batch_enabled='TRUE',retail_price_slabs='[{"from_qty":"5","price":"280"}]')
    second=rich|dict(sku='SECOND',option_label='10 kg',alternate_unit='',conversion_factor='',aliases='',retail_price_slabs='')
    made=admin.post(URL+'bulk-import',content=workbook([[x[h] for h in HEADERS] for x in (rich,second)],HEADERS,'Products',()))
    assert made.status_code==200,made.text
    file,before=export(admin)
    mine=next(r for r in before if r['sku']=='000123')
    assert {h:mine[h] for h in ('product_name','description','tone','unit','retail_price','aliases','hsn_code','tax_effective_from','batch_enabled','conversion_factor')}=={**{h:rich[h] for h in ('product_name','description','tone','unit','retail_price','aliases','hsn_code','tax_effective_from','batch_enabled','conversion_factor')}}
    assert admin.post(URL+'bulk-import',content=file).status_code==422
    with SessionLocal.begin() as db:
        db.execute(update(Product).values(name='Old '+func.cast(Product.id,Product.name.type),active=False));db.execute(update(Variant).values(sku='OLD-'+func.cast(Variant.id,Variant.sku.type)))
    again=admin.post(URL+'bulk-import',content=file)
    assert again.status_code==200,again.text
    assert again.json()['variants_created']==len(before)
    assert export(admin)[1]==before


def test_same_book_as_the_template_with_unready_products_beside_it():
    admin=priced()
    with SessionLocal.begin() as db:
        first,second=db.scalars(select(Variant).order_by(Variant.id).limit(2));first.wholesale_price=None;second.active=False
        no_price,off=first.sku,second.sku
        db.add(Product(name='No option yet',category='Setup',description='',tone='sage',active=False))
    file,rows=export(admin)
    template=admin.get(URL+'import-template').content
    with ZipFile(BytesIO(template)) as a,ZipFile(BytesIO(file)) as b:
        for n in (2,3):assert a.read(f'xl/worksheets/sheet{n}.xml')==b.read(f'xl/worksheets/sheet{n}.xml')
    assert not {no_price,off}&{r['sku'] for r in rows}
    setup=product_rows(file,HEADERS,'Needs setup')
    assert {r['product_name'] for r in setup}>={'No option yet'} and no_price in {r['sku'] for r in setup}
    assert [r['sku'] for r in product_rows(file,HEADERS,'Archived')]==[off]


def test_export_follows_group_and_search_and_is_for_admins():
    admin=priced()
    with SessionLocal() as db:
        v=db.scalar(select(Variant).where(Variant.wholesale_price.is_not(None)).order_by(Variant.id));p=db.get(Product,v.product_id);group,name=p.category,p.name
    assert {r['category'] for r in export(admin,category=group)[1]}=={group}
    assert {r['product_name'] for r in export(admin,search=name)[1]}=={name}
    assert admin.get(URL+'export',params={'search':'nothing like this'}).status_code==200
    for other in ('manager@gmail.com','cashier@gmail.com'):assert login(other).get(URL+'export').status_code==403


def test_columns_after_z():
    assert [column_name(i) for i in (0,25,26,51,52,701,702)]==['A','Z','AA','AZ','BA','ZZ','AAA']
