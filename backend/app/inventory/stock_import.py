"""Branch-scoped, atomic stock replacement with optimistic concurrency checks."""
from decimal import Decimal, InvalidOperation
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape
from xml.etree.ElementTree import ParseError
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..core.db import database
from ..models import Branch, Product, Stock, Variant, Movement
from ..core.security import current_user, scope
from ..core.services import audit, get_or_404, idempotent, lock_stock
from ..catalogue.units import validate_quantity
from ..importers.xlsx_import import product_rows

router=APIRouter(prefix='/api/v1/inventory')
HEADERS=('branch_id','sku','product','option','unit','current_on_hand','new_on_hand')


def column_name(index):
    name=''
    while index>=0:index,name=index//26-1,chr(65+index%26)+name
    return name


def workbook(records, headers=HEADERS, sheet_name='Stock', numeric_columns=(0,5,6)):
    """Small dependency-free XLSX writer for the application's download endpoint."""
    rows=[]
    for n,record in enumerate([headers,*records],1):
        cells=[]
        for i,value in enumerate(record):
            ref=f'{column_name(i)}{n}'
            if n>1 and i in numeric_columns and value!='':
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
            else:cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>')
        rows.append(f'<row r="{n}">'+''.join(cells)+'</row>')
    output=BytesIO()
    with ZipFile(output,'w',ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr('xl/workbook.xml',f'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="{escape(sheet_name)}" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="42" customWidth="1"/><col min="3" max="4" width="35" customWidth="1"/><col min="5" max="7" width="20" customWidth="1"/></cols><sheetData>'+''.join(rows)+'</sheetData></worksheet>')
    return output.getvalue()


def authorize(db,user,branch_id):
    scope(user,branch_id,('admin','manager'))
    branch=get_or_404(db,Branch,branch_id)
    if not branch.active:raise HTTPException(409,'This branch is inactive.')


@router.get('/import-template')
def template(branch_id:int,user=Depends(current_user),db=Depends(database)):
    authorize(db,user,branch_id)
    records=db.execute(select(Stock,Variant,Product).join(Variant,Stock.variant_id==Variant.id).join(Product,Variant.product_id==Product.id).where(Stock.branch_id==branch_id).order_by(Variant.id)).all()
    payload=workbook([(branch_id,v.sku,p.name,v.label,v.unit,str(s.on_hand),'') for s,v,p in records])
    return Response(payload,media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':f'attachment; filename="CHINNU_Stock_Branch_{branch_id}.xlsx"'})


class Entry(BaseModel):
    variant_id:int
    expected:Decimal=Field(ge=0,lt=100000000000,decimal_places=3)
    quantity:Decimal=Field(ge=0,lt=100000000000,decimal_places=3)


class Import(BaseModel):
    branch_id:int
    reason:str=Field(min_length=3,max_length=500)
    items:list[Entry]=Field(min_length=1,max_length=5000)


def validate(db,items,stocks):
    for item in items:
        s=stocks[item.variant_id]
        v=db.get(Variant,item.variant_id)
        validate_quantity(db,v.unit,item.quantity)
        if s.on_hand!=item.expected:raise HTTPException(409,f'{v.sku}: stock changed. Download a fresh template and preview again.')
        if item.quantity<s.reserved+s.damaged:raise HTTPException(409,f'{v.sku}: on-hand cannot be less than reserved plus damaged stock.')


@router.post('/import-preview')
async def preview(request:Request,branch_id:int,user=Depends(current_user),db=Depends(database)):
    authorize(db,user,branch_id)
    payload=bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload)>5_000_000:raise HTTPException(422,'The Excel file must be 5 MB or smaller.')
    try:rows=product_rows(payload,HEADERS,'Stock',5000)
    except (ValueError,KeyError,IndexError,ParseError) as e:raise HTTPException(422,'Invalid workbook. '+str(e))
    result=[];seen=set()
    for n,r in enumerate(rows,2):
        if not r['new_on_hand']:continue
        try:
            if r['branch_id']!=str(branch_id):raise ValueError('Wrong branch. Download the template for this branch.')
            if r['sku'] in seen:raise ValueError('Duplicate SKU.')
            seen.add(r['sku'])
            v=db.scalar(select(Variant).where(Variant.sku==r['sku']))
            if not v:raise ValueError('Unknown SKU.')
            if r['unit']!=v.unit:raise ValueError('The unit must match the product selling unit.')
            item=Entry(variant_id=v.id,expected=Decimal(r['current_on_hand']),quantity=Decimal(r['new_on_hand']))
            s=db.scalar(select(Stock).where(Stock.branch_id==branch_id,Stock.variant_id==v.id))
            if not s:raise ValueError('This item is not stocked at this branch.')
            validate(db,[item],{v.id:s})
            result.append({**item.model_dump(mode='json'),'sku':v.sku,'name':db.get(Product,v.product_id).name,'unit':v.unit,'change':str(item.quantity-item.expected)})
        except (ValueError,InvalidOperation) as e:raise HTTPException(422,f'Row {n}: {e}')
    if not result:raise HTTPException(422,'Enter new_on_hand for at least one item. Blank cells are skipped; zero clears only available stock.')
    return {'items':result,'changed':sum(Decimal(r['change'])!=0 for r in result)}


@router.post('/bulk-import')
def apply(data:Import,user=Depends(current_user),db=Depends(database),idempotency_key:str|None=Header(default=None)):
    authorize(db,user,data.branch_id)
    if not data.reason.strip():raise HTTPException(422,'Enter an import reason.')
    ids=[i.variant_id for i in data.items]
    if len(set(ids))!=len(ids):raise HTTPException(422,'Duplicate items are not allowed.')
    def perform():
        stocks=lock_stock(db,data.branch_id,ids)
        validate(db,data.items,stocks)
        changed=0
        for item in data.items:
            s=stocks[item.variant_id];delta=item.quantity-s.on_hand
            if not delta:continue
            s.on_hand=item.quantity;changed+=1
            db.add(Movement(branch_id=data.branch_id,variant_id=item.variant_id,delta=delta,kind='adjust_up' if delta>0 else 'adjust_down',reference='bulk-import',reason=data.reason.strip(),actor_id=user.id))
            audit(db,user,'inventory.bulk_import',s.id,before=str(item.expected),after=str(item.quantity),reason=data.reason.strip())
        return {'ok':True,'changed':changed}
    return idempotent(db,user,'inventory.bulk_import',idempotency_key,data.model_dump(mode='json'),perform)
