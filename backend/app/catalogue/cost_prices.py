"""What the shop pays for each selling option. Only administrators see it."""
from decimal import Decimal, InvalidOperation
from xml.etree.ElementTree import ParseError
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from ..core.db import database
from ..models import Product, Variant
from ..core.security import current_user, require
from ..core.services import audit, idempotent
from ..inventory.stock_import import workbook
from ..importers.xlsx_import import product_rows

router=APIRouter(prefix='/api/v1/admin/cost-prices')
HEADERS=('sku','product','option','unit','retail_price','wholesale_price','current_cost_price','new_cost_price')


def admin(user=Depends(current_user)):
    require(user,('admin',));return user


def text(value):return '' if value is None else str(value)


def set_cost(db,user,variant,cost,source):
    """The one place a cost price changes, so every change is in the activity history."""
    if variant.cost_price==cost:return False
    audit(db,user,'cost_price.change',variant.id,before=text(variant.cost_price) or None,after=text(cost) or None,source=source)
    variant.cost_price=cost
    return True


def lowest_price(variant):
    """The least a customer can pay per unit, before offers."""
    slabs=[*(variant.retail_price_slabs or []),*(variant.wholesale_price_slabs or [])]
    return min(x for x in (variant.price,variant.wholesale_price,*(Decimal(str(s['price'])) for s in slabs)) if x is not None)


def on_sale():
    return select(Variant,Product).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True).order_by(Product.category,Product.name,Variant.id)


@router.get('')
def summary(user=Depends(admin),db=Depends(database)):
    total,known=db.execute(select(func.count(Variant.id),func.count(Variant.cost_price)).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True)).one()
    return {'total':total,'known':known}


@router.get('/template')
def template(missing:bool=Query(False),user=Depends(admin),db=Depends(database)):
    q=on_sale()
    if missing:q=q.where(Variant.cost_price==None)
    records=[(v.sku,p.name,v.label,v.unit,v.price,text(v.wholesale_price),text(v.cost_price),'') for v,p in db.execute(q)]
    return Response(workbook(records,HEADERS,'Cost prices',(4,5,6,7)),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':'attachment; filename="CHINNU_Cost_Prices.xlsx"'})


class Entry(BaseModel):
    variant_id:int
    expected:Decimal|None=None
    cost_price:Decimal=Field(gt=0,le=1000000,max_digits=12,decimal_places=2)


class Import(BaseModel):
    items:list[Entry]=Field(min_length=1,max_length=5000)


@router.post('/preview')
async def preview(request:Request,user=Depends(admin),db=Depends(database)):
    payload=bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload)>5_000_000:raise HTTPException(422,'The Excel file must be 5 MB or smaller.')
    try:rows=product_rows(payload,HEADERS,'Cost prices',5000)
    except (ValueError,KeyError,IndexError,ParseError) as e:raise HTTPException(422,'This file could not be read. '+str(e))
    known={v.sku:(v,p) for v,p in db.execute(on_sale())}
    result=[];errors=[];seen=set()
    for n,r in enumerate(rows,2):
        if not r['new_cost_price']:continue
        try:
            if r['sku'] in seen:raise ValueError(f'SKU {r["sku"]} is in the file twice.')
            seen.add(r['sku'])
            if r['sku'] not in known:raise ValueError(f'SKU {r["sku"]} was not found.')
            v,p=known[r['sku']]
            try:cost=Decimal(r['new_cost_price'].replace(',',''))
            except InvalidOperation:raise ValueError(f'"{r["new_cost_price"]}" is not a price.')
            if not cost.is_finite() or not 0<cost<=1000000 or cost!=round(cost,2):raise ValueError('The cost price must be above zero, at most 1,000,000, with up to 2 decimal places.')
            result.append({'variant_id':v.id,'sku':v.sku,'name':f'{p.name} · {v.label}','unit':v.unit,'expected':text(v.cost_price) or None,'cost_price':str(round(cost,2)),'price':str(v.price),'below_cost':lowest_price(v)<cost})
        except ValueError as e:errors.append(f'Row {n}: {e}')
    if errors:raise HTTPException(422,' '.join(errors[:20])+(' More errors were left out.' if len(errors)>20 else ''))
    if not result:raise HTTPException(422,'Enter new_cost_price for at least one product. Empty cells are skipped.')
    return {'items':[x for x in result if x['expected'] is None or Decimal(x['expected'])!=Decimal(x['cost_price'])],'same':sum(x['expected'] is not None and Decimal(x['expected'])==Decimal(x['cost_price']) for x in result)}


@router.post('/import')
def apply(data:Import,user=Depends(admin),db=Depends(database),idempotency_key:str|None=Header(default=None)):
    ids=[x.variant_id for x in data.items]
    if len(set(ids))!=len(ids):raise HTTPException(422,'A product is listed twice.')
    def perform():
        found={v.id:v for v in db.scalars(select(Variant).where(Variant.id.in_(ids)).order_by(Variant.id).with_for_update(key_share=True).execution_options(populate_existing=True))}
        changed=0
        for x in data.items:
            v=found.get(x.variant_id)
            if not v:raise HTTPException(404,'A product in this file no longer exists. Upload the file again.')
            if v.cost_price!=x.expected:raise HTTPException(409,f'The cost price of {v.sku} changed after you uploaded the file. Upload it again.')
            changed+=set_cost(db,user,v,x.cost_price,'excel')
        return {'changed':changed}
    return idempotent(db,user,'cost_prices.import',idempotency_key,data.model_dump(mode='json'),perform)
