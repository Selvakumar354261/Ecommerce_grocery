"""Units a shop adds next to the standard ones."""
from sqlalchemy import select

from app.core.db import SessionLocal
from app.models.master_models import MasterUnit
from app.models import Stock, Variant
from app.catalogue.units import mix_group
from decimal import Decimal
from conftest import login
from test_selling_units import option
from test_standard_units import add_units

URL='/api/v1/admin/units'


def make(admin,symbol='tray',name='Egg tray',places=0):
    return admin.post(URL,json={'symbol':symbol,'name':name,'decimal_places':places})


def product(admin,unit,**kwargs):
    return admin.post('/api/v1/admin/products',json={'name':f'Goods by {unit}','category':'Test','variants':[option(unit,**kwargs)]})


def test_added_unit_is_offered_used_and_protected():
    add_units();admin=login()
    refused=product(admin,'tray');assert refused.status_code==422 and 'Settings > Units' in refused.json()['detail']
    made=make(admin);assert made.status_code==201,made.text
    ident=made.json()['id'];assert made.json()['own'] and made.json()['products']==0
    assert next(u for u in admin.get('/api/v1/units').json() if u['symbol']=='tray')=={'symbol':'tray','name':'Egg tray','decimal_places':0,'default_min_qty':'1','default_step':'1','default_max_qty':'100'}
    assert product(admin,'tray',min_qty='0.5',step='0.5').status_code==422
    # Not used yet: everything can change.
    assert admin.put(f'{URL}/{ident}',json={'symbol':'Tray','name':'Tray of 30','decimal_places':0}).json()['symbol']=='Tray'
    saved=product(admin,'Tray',details={'hsn_code':'0407'});assert saved.status_code==200,saved.text
    assert next(u for u in admin.get(URL).json() if u['id']==ident)['products']==1
    for body in ({'symbol':'trays','name':'Tray','decimal_places':0},{'symbol':'Tray','name':'Tray','decimal_places':2}):
        assert admin.put(f'{URL}/{ident}',json=body).status_code==409
    assert admin.put(f'{URL}/{ident}',json={'symbol':'Tray','name':'Egg tray','decimal_places':0}).json()['name']=='Egg tray'
    gone=admin.delete(f'{URL}/{ident}');assert gone.status_code==409 and '1 product is sold by the Tray' in gone.json()['detail']


def test_unit_in_parts_asks_for_the_quantity_at_the_till():
    add_units();admin=login();cashier=login('cashier@gmail.com')
    made=make(admin,'quintal','100 kilograms',3).json();assert made['default_min_qty']=='0.25'
    assert product(admin,'quintal',min_qty='0.25',step='0.25').status_code==200
    with SessionLocal.begin() as db:
        ident=db.scalar(select(Variant.id).where(Variant.unit=='quintal'))
        db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==ident)).on_hand=Decimal('5')
    buyer=cashier.post('/api/v1/pos/customers/prepare',json={'branch_id':1,'customer_mobile':'9876543210','customer_name':'BUYER'}).json()
    scan=cashier.get('/api/v1/pos/scan',params={'branch_id':1,'code':'SELL-quintal','customer_id':buyer['customer_id']}).json()
    assert scan['unit']=='quintal' and scan['requires_quantity'] is True
    sale=cashier.post('/api/v1/sales',json={'branch_id':1,'items':[{'variant_id':ident,'quantity':'1.25'}],'payment_method':'upi','customer_mobile':'9876543210','customer_name':'BUYER'},headers={'Idempotency-Key':'quintal'})
    assert sale.status_code==201 and sale.json()['total']=='125.00',sale.text


def test_doubles_and_kept_names_are_refused():
    add_units();admin=login()
    for symbol,name in (('BAG','Sack'),('sack','bag'),('btl','Bottle'),('Bottle','Glass bottle'),('hr','Hour'),('12','Twelve'),('x'*21,'Long')):
        assert make(admin,symbol,name).status_code==422,(symbol,name)
    assert make(admin,'roll','Roll',4).status_code==422
    assert make(admin,'roll','Roll').status_code==201 and make(admin,'Roll','Paper roll').status_code==422
    # Known from before: stays whole.
    pack=make(admin,'Pack','Pack',3).json();assert pack['symbol']=='pack' and pack['decimal_places']==0
    assert product(admin,'pack',details={'hsn_code':'1006'}).status_code==200


def test_removed_unit_can_come_back_and_second_units_are_not_offered():
    add_units();admin=login();symbols=lambda:{u['symbol'] for u in admin.get('/api/v1/units').json()}
    ident=make(admin).json()['id'];assert admin.delete(f'{URL}/{ident}').status_code==200
    assert 'tray' not in symbols() and admin.delete(f'{URL}/{ident}').status_code==404 and make(admin).json()['id']==ident
    assert product(admin,'bag',details={'alternate_unit':'crate','conversion_factor':'4'}).status_code==200
    assert 'crate' not in symbols() and make(admin,'Crate','Crate').status_code==201 and 'Crate' in symbols()
    with SessionLocal() as db:assert len(db.scalars(select(MasterUnit).where(MasterUnit.symbol.ilike('crate'))).all())==1


def test_standard_units_keep_their_rules_and_only_admins_manage_units():
    add_units();admin=login();tin=next(u for u in admin.get(URL).json() if u['symbol']=='Tin')
    body={'symbol':'Tin','name':'Oil tin','decimal_places':2}
    assert not tin['own'] and admin.put(f"{URL}/{tin['id']}",json=body).json()['name']=='Oil tin'
    assert admin.put(f"{URL}/{tin['id']}",json={**body,'decimal_places':0}).status_code==422 and admin.delete(f"{URL}/{tin['id']}").status_code==422
    manager=login('manager@gmail.com')
    assert manager.get(URL).status_code==403 and make(manager).status_code==403


def test_mixed_offer_at_the_till_counts_an_own_loose_unit_by_itself():
    from test_custom_offers import buy_get,saving
    add_units();admin=login();till=login('cashier@gmail.com');make(admin,'quintal','100 kilograms',3)
    assert product(admin,'quintal',min_qty='0.25',step='0.25').status_code==200
    with SessionLocal.begin() as db:
        ident=db.scalar(select(Variant.id).where(Variant.unit=='quintal'))
        db.scalar(select(Stock).where(Stock.branch_id==1,Stock.variant_id==ident)).on_hand=Decimal('9')
    buy_get(admin,rules={'mix':True,'max_per_bill':1})
    assert saving(till,(1,1),(ident,2))=='0' and saving(till,(ident,3))=='100.00'


def test_added_unit_works_in_the_excel_import():
    from io import BytesIO
    from zipfile import ZipFile
    from test_product_import_latest import row,send
    add_units();admin=login();sheet=[row(unit='tray',category='Eggs')]
    refused=send(admin,sheet);assert refused.status_code==422 and 'tray' in refused.text
    make(admin)
    with ZipFile(BytesIO(admin.get('/api/v1/admin/products/import-template').content)) as z:assert b'tray' in z.read('xl/worksheets/sheet3.xml')
    assert send(admin,sheet).status_code==200
    with SessionLocal() as db:assert db.scalar(select(Variant.unit).where(Variant.sku=='000123456789'))=='tray'


def test_offers_never_count_loose_goods_together_with_packs():
    assert mix_group('tray',Decimal(1))==mix_group('bag',Decimal('.25'))=='pieces'
    assert mix_group('quintal',Decimal('.25'))=='quintal' and mix_group('kg',Decimal(1))=='kg'
