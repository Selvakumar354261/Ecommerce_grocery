"""Current product form's Excel contract and contextual template instructions."""
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET
from .stock_import import workbook
from .xlsx_import import HEADERS, NS, REL_NS, PKG_REL_NS
from .units import unit_catalogue


def parse_details(row):
    def boolean(field):
        value=row[field].lower()
        if value not in ('','true','false','yes','no','1','0'):raise ValueError(f'{field} must be TRUE or FALSE.')
        return value in ('true','yes','1')
    return {**{k:row[k] for k in ('alternate_unit','hsn_code','taxability')},
        **{k:row[k] or None for k in ('conversion_factor','conversion_denominator','tax_effective_from')},
        'aliases':[v.strip() for v in row['aliases'].split(',') if v.strip()],
        'batch_enabled':boolean('batch_enabled'),'perishable':boolean('perishable')}


def import_template(db):
    # Leave the Products sheet empty to avoid accidentally importing example data.
    base=workbook([],HEADERS,'Products',())
    units=unit_catalogue(db)
    notes=[
        ('Scope','Creates NEW products globally. Receive stock separately in Inventory. Existing products and prices are not overwritten.'),
        ('Required columns','product_name, category, tone, sku, option_label, unit, retail_price, wholesale_price, min_qty, step, max_qty'),
        ('Grouping','Repeat the same product_name/category/description/tone for multiple selling options. Maximum 20 options per product and 1,000 rows per import.'),
        ('category','Stock group, for example 05 Kg Rice Bag. Existing groups or a new group name are allowed.'),
        ('tone','Packaging colour: sage, gold, rose or clay.'),
        ('sku','Unique SKU / barcode, 2–60 characters. Keep as text to preserve leading zeroes.'),
        ('Prices','Both retail_price and wholesale_price are required, greater than zero, at most 1,000,000, with up to 2 decimal places.'),
        ('Quantities','min_qty, step and max_qty must be positive. Maximum must be at least minimum. Follow unit precision shown below.'),
        ('Unit symbols','Use the exact unit symbol, including capital letters. Stock and selling use the same unit. No automatic stock conversion.'),
        ('Optional fields','description, alternate_unit, conversion_factor, conversion_denominator, aliases, hsn_code, taxability, tax_effective_from, batch_enabled, perishable'),
        ('Conversion','For alternate_unit, enter conversion_factor. conversion_denominator defaults to 1. Alternate unit must differ from the selling unit.'),
        ('aliases','Comma-separated alternative names.'),
        ('tax_effective_from','Optional date in YYYY-MM-DD text format. Format the column as Text before entering dates.'),
        ('Flags','batch_enabled and perishable accept TRUE or FALSE. Blank means false.'),
        ('Quantity price slabs','Optional retail_price_slabs and wholesale_price_slabs: JSON lists, e.g. [{"from_qty":"5","price":"280"},{"from_qty":"10","price":"270"}]. Blank means no slabs. Highest qualifying threshold applies to all units.'),
        ('Validation','Paste values, not formulas. Any invalid row rejects the entire import. Blank product rows are ignored.'),
    ]
    guide=workbook(notes,('Field','Instructions'),'Instructions',())
    unit_file=workbook([(u['symbol'],u['name'],u['decimal_places'],u['default_min_qty'],u['default_step'],u['default_max_qty']) for u in units],('symbol','name','decimal_places','suggested_min_qty','suggested_step','suggested_max_qty'),'Units',(2,3,4,5))
    output=BytesIO()
    with ZipFile(BytesIO(base)) as source,ZipFile(output,'w',ZIP_DEFLATED) as target:
        for name in source.namelist():
            data=source.read(name)
            if name=='xl/workbook.xml':
                root=ET.fromstring(data);sheets=root.find(f'{{{NS}}}sheets')
                for n,label in ((2,'Instructions'),(3,'Units')):ET.SubElement(sheets,f'{{{NS}}}sheet',{'name':label,'sheetId':str(n),f'{{{REL_NS}}}id':f'rId{n}'})
                data=ET.tostring(root)
            elif name=='xl/_rels/workbook.xml.rels':
                root=ET.fromstring(data)
                for n in (2,3):ET.SubElement(root,f'{{{PKG_REL_NS}}}Relationship',{'Id':f'rId{n}','Type':REL_NS+'/worksheet','Target':f'worksheets/sheet{n}.xml'})
                data=ET.tostring(root)
            elif name=='[Content_Types].xml':
                root=ET.fromstring(data);namespace='http://schemas.openxmlformats.org/package/2006/content-types'
                for n in (2,3):ET.SubElement(root,f'{{{namespace}}}Override',{'PartName':f'/xl/worksheets/sheet{n}.xml','ContentType':'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'})
                data=ET.tostring(root)
            target.writestr(name,data)
        for n,payload in ((2,guide),(3,unit_file)):
            with ZipFile(BytesIO(payload)) as sheet:target.writestr(f'xl/worksheets/sheet{n}.xml',sheet.read('xl/worksheets/sheet1.xml'))
    return output.getvalue()
