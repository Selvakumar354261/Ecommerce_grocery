"""Current product form's Excel contract and contextual template instructions."""
import json
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET
from sqlalchemy import select
from ..models.master_models import MasterStockItem, MasterTaxDetail, MasterUnit
from ..models import Variant
from ..inventory.stock_import import workbook
from ..importers.xlsx_import import HEADERS, NS, REL_NS, PKG_REL_NS
from .units import unit_catalogue


NUMBERS={HEADERS.index(h) for h in ('retail_price','wholesale_price','cost_price','min_qty','step','max_qty','conversion_factor','conversion_denominator')}


def plain(value):return '' if value is None else f'{value.normalize():f}'


def parse_details(row):
    def boolean(field):
        value=row[field].lower()
        if value not in ('','true','false','yes','no','1','0'):raise ValueError(f'{field} must be TRUE or FALSE.')
        return value in ('true','yes','1')
    return {**{k:row[k] for k in ('alternate_unit','hsn_code','taxability')},
        **{k:row[k] or None for k in ('conversion_factor','conversion_denominator','tax_effective_from')},
        'aliases':[v.strip() for v in row['aliases'].split(',') if v.strip()],
        'batch_enabled':boolean('batch_enabled'),'perishable':boolean('perishable')}


def export_products(db,products):
    """The import template filled with products, so the file can be edited and imported again without changing its columns."""
    ids=[p.id for p in products]
    options={};details={}
    for v in db.scalars(select(Variant).where(Variant.product_id.in_(ids)).order_by(Variant.id)):options.setdefault(v.product_id,[]).append(v)
    symbols=dict(db.execute(select(MasterUnit.id,MasterUnit.symbol)).all())
    for item in db.scalars(select(MasterStockItem).where(MasterStockItem.variant_id.is_not(None))):
        alternate=symbols.get(item.alternate_unit_id,'')
        details[item.variant_id]={'alternate_unit':alternate,'conversion_factor':plain(item.conversion_numerator) if alternate else '','conversion_denominator':plain(item.conversion_denominator) if alternate else '',
            'aliases':', '.join(item.aliases or []),'batch_enabled':'TRUE' if item.batch_enabled else 'FALSE','perishable':'TRUE' if item.perishable else 'FALSE'}
    # Oldest first, so the newest tax details are the ones kept, as in the product form.
    for variant,tax in db.execute(select(MasterStockItem.variant_id,MasterTaxDetail).join(MasterTaxDetail,MasterTaxDetail.stock_item_id==MasterStockItem.id).where(MasterStockItem.variant_id.is_not(None)).order_by(MasterTaxDetail.effective_from.asc().nulls_last(),MasterTaxDetail.id)):
        details[variant].update(hsn_code=tax.hsn_code or '',taxability=tax.taxability or '',tax_effective_from=tax.effective_from or '')
    def slabs(values):return json.dumps(values,default=str) if values else ''
    def line(values):return [''.join(c for c in str(values.get(h,'')) if c>=' ' or c in '\n\t') for h in HEADERS]
    ready=[];setup=[];archived=[]
    for p in products:
        about={'product_name':p.name,'category':p.category,'description':p.description or '','tone':p.tone}
        if not options.get(p.id):setup.append(line(about))
        for v in options.get(p.id,[]):
            target=archived if not (p.active and v.active) else setup if v.wholesale_price is None else ready
            target.append(line({**about,'sku':v.sku,'option_label':v.label,'unit':v.unit,'retail_price':v.price,'wholesale_price':'' if v.wholesale_price is None else v.wholesale_price,
                'cost_price':'' if v.cost_price is None else v.cost_price,'min_qty':plain(v.min_qty),'step':plain(v.step),'max_qty':plain(v.max_qty),'batch_enabled':'FALSE','perishable':'FALSE',**details.get(v.id,{}),'retail_price_slabs':slabs(v.retail_price_slabs),'wholesale_price_slabs':slabs(v.wholesale_price_slabs)}))
    # Import reads only the Products sheet. What it could not accept, or should not bring back, stays visible beside it.
    extra=[(name,workbook(rows,HEADERS,name,NUMBERS)) for name,rows in (('Needs setup',setup),('Archived',archived)) if rows]
    return template_book(db,ready,extra)


def import_template(db):
    # Leave the Products sheet empty to avoid accidentally importing example data.
    return template_book(db,[])


def template_book(db,records,extra=()):
    base=workbook(records,HEADERS,'Products',NUMBERS)
    units=unit_catalogue(db)
    notes=[
        ('Scope','Creates NEW products globally. Receive stock separately in Inventory. Existing products and prices are not overwritten.'),
        ('Required columns','product_name, category, tone, sku, option_label, unit, retail_price, wholesale_price, min_qty, step, max_qty'),
        ('Grouping','Repeat the same product_name/category/description/tone for multiple selling options. Maximum 20 options per product and 1,000 rows per import.'),
        ('category','Stock group, for example 05 Kg Rice Bag. Existing groups or a new group name are allowed.'),
        ('tone','Packaging colour: sage, gold, rose or clay.'),
        ('sku','Unique SKU / barcode, 2–60 characters. Keep as text to preserve leading zeroes.'),
        ('Prices','Both retail_price and wholesale_price are required, greater than zero, at most 1,000,000, with up to 2 decimal places.'),
        ('cost_price','Optional. What you pay to buy one unit. Same number format as the selling prices. Customers and cashiers never see it.'),
        ('Quantities','min_qty, step and max_qty must be positive. Maximum must be at least minimum. Follow unit precision shown below.'),
        ('Unit symbols','Use the exact unit symbol, including capital letters. Stock and selling use the same unit. No automatic stock conversion.'),
        ('Optional fields','description, cost_price, alternate_unit, conversion_factor, conversion_denominator, aliases, hsn_code, taxability, tax_effective_from, batch_enabled, perishable'),
        ('Conversion','For alternate_unit, enter conversion_factor. conversion_denominator defaults to 1. Alternate unit must differ from the selling unit.'),
        ('aliases','Comma-separated alternative names.'),
        ('tax_effective_from','Optional date in YYYY-MM-DD text format. Format the column as Text before entering dates.'),
        ('Flags','batch_enabled and perishable accept TRUE or FALSE. Blank means false.'),
        ('Quantity price slabs','Optional retail_price_slabs and wholesale_price_slabs: JSON lists, e.g. [{"from_qty":"5","price":"280"},{"from_qty":"10","price":"270"}]. Blank means no slabs. Highest qualifying threshold applies to all units.'),
        ('Validation','Paste values, not formulas. Any invalid row rejects the entire import. Blank product rows are ignored.'),
    ]
    guide=workbook(notes,('Field','Instructions'),'Instructions',())
    unit_file=workbook([(u['symbol'],u['name'],u['decimal_places'],u['default_min_qty'],u['default_step'],u['default_max_qty']) for u in units],('symbol','name','decimal_places','suggested_min_qty','suggested_step','suggested_max_qty'),'Units',(2,3,4,5))
    added=list(enumerate([('Instructions',guide),('Units',unit_file),*extra],2))
    output=BytesIO()
    with ZipFile(BytesIO(base)) as source,ZipFile(output,'w',ZIP_DEFLATED) as target:
        for name in source.namelist():
            data=source.read(name)
            if name=='xl/workbook.xml':
                root=ET.fromstring(data);sheets=root.find(f'{{{NS}}}sheets')
                for n,(label,_) in added:ET.SubElement(sheets,f'{{{NS}}}sheet',{'name':label,'sheetId':str(n),f'{{{REL_NS}}}id':f'rId{n}'})
                data=ET.tostring(root)
            elif name=='xl/_rels/workbook.xml.rels':
                root=ET.fromstring(data)
                for n,_ in added:ET.SubElement(root,f'{{{PKG_REL_NS}}}Relationship',{'Id':f'rId{n}','Type':REL_NS+'/worksheet','Target':f'worksheets/sheet{n}.xml'})
                data=ET.tostring(root)
            elif name=='[Content_Types].xml':
                root=ET.fromstring(data);namespace='http://schemas.openxmlformats.org/package/2006/content-types'
                for n,_ in added:ET.SubElement(root,f'{{{namespace}}}Override',{'PartName':f'/xl/worksheets/sheet{n}.xml','ContentType':'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'})
                data=ET.tostring(root)
            target.writestr(name,data)
        for n,(_,payload) in added:
            with ZipFile(BytesIO(payload)) as sheet:target.writestr(f'xl/worksheets/sheet{n}.xml',sheet.read('xl/worksheets/sheet1.xml'))
    return output.getvalue()
