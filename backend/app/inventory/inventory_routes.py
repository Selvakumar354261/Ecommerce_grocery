"""Branch stock, barcodes and movements."""
from ..core.common import *

router=APIRouter()

@router.get(prefix+'/inventory')
def inventory(branch_id:int|None=None,threshold:Decimal|None=Query(default=None,ge=0,le=100000),comparison:str|None=Query(default=None,pattern='^(lt|gt)$'),search:str=Query(default='',max_length=180),low:bool=False,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id)
    if (threshold is None)!=(comparison is None):raise HTTPException(422,'Threshold and comparison must be provided together.')
    statement=select(Stock)
    if branch_id is not None: statement=statement.where(Stock.branch_id==branch_id)
    if threshold is not None:
        availability=Stock.on_hand-Stock.reserved-Stock.damaged
        statement=statement.where(availability<threshold if comparison=='lt' else availability>threshold)
    if low:statement=statement.where(Stock.on_hand-Stock.reserved-Stock.damaged<=Stock.reorder)
    if search.strip():statement=statement.join(Variant,Variant.id==Stock.variant_id).join(Product,Product.id==Variant.product_id).where(or_(Product.name.icontains(search.strip(),autoescape=True),Variant.sku.icontains(search.strip(),autoescape=True)))
    stocks=db.scalars(paging.query(db,statement.order_by(Stock.variant_id,Stock.id))).all()
    result=[]
    for s in stocks:
        v=db.get(Variant,s.variant_id);p=db.get(Product,v.product_id)
        result.append({**row(s),'branch_name':db.get(Branch,s.branch_id).name,'name':p.name,'label':v.label,'sku':v.sku,'unit':v.unit,'price':v.price,'available':available(s),'low':available(s)<=s.reorder})
    return paging.result(result)

@router.get(prefix+'/inventory/barcodes')
def inventory_barcodes(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB):
    if branch_id is None:require(user,('admin',))
    else:scope(user,branch_id,('admin','manager','inventory'))
    statement=select(Stock)
    if branch_id is not None:statement=statement.where(Stock.branch_id==branch_id)
    result={}
    for stock in db.scalars(statement).all():
        quantity=available(stock)
        if quantity<=0:continue
        variant=db.get(Variant,stock.variant_id);product=db.get(Product,variant.product_id) if variant else None
        if not variant or not product or not variant.active or not product.active:continue
        current=result.setdefault(variant.id,{'variant_id':variant.id,'name':product.name,'label':variant.label,'sku':variant.sku,'unit':variant.unit,'available':'0'})
        current['available']=str(Decimal(current['available'])+quantity)
    return sorted(result.values(),key=lambda item:(item['name'].lower(),item['label'].lower()))

@router.get(prefix+'/inventory/barcodes/{variant_id}.svg')
def inventory_barcode_svg(variant_id:int,branch_id:int|None=None,user:User=UserDep,db:DBSession=DB):
    if branch_id is None:require(user,('admin',))
    else:scope(user,branch_id,('admin','manager','inventory'))
    variant=get_or_404(db,Variant,variant_id);product=get_or_404(db,Product,variant.product_id)
    statement=select(Stock).where(Stock.variant_id==variant_id)
    if branch_id is not None:statement=statement.where(Stock.branch_id==branch_id)
    if not any(available(stock)>0 for stock in db.scalars(statement).all()) or not variant.active or not product.active:raise HTTPException(404,'No stocked product found for this barcode.')
    try:svg=code128_svg(variant.sku)
    except ValueError as error:raise HTTPException(422,str(error))
    return Response(content=svg,media_type='image/svg+xml',headers={'Cache-Control':'private, max-age=300'})

@router.get(prefix+'/inventory/barcode-sheet',response_class=HTMLResponse)
def inventory_barcode_sheet(user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager','inventory'))
    branch_id=None if user.role=='admin' else user.branch_id
    items=inventory_barcodes(branch_id,user,db)
    labels=[]
    for item in items:
        try:barcode=code128_svg(item['sku'])
        except ValueError:continue
        labels.append(f'<article><strong>{escape(item["name"])}</strong><span>{escape(item["label"])}</span>{barcode}<code>{escape(item["sku"])}</code></article>')
    scope_name='All branches' if branch_id is None else escape(db.get(Branch,branch_id).name)
    return HTMLResponse(f'''<!doctype html><html><head><meta charset="utf-8"><title>CHINNU barcode labels</title><style>body{{font-family:Arial,sans-serif;color:#172e23;margin:24px}}header{{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}}h1{{font-size:22px;margin:0}}button{{background:#1f573f;color:white;border:0;border-radius:7px;padding:10px 16px;font-weight:bold}}main{{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}}article{{border:1px dashed #8d9990;border-radius:6px;padding:12px;text-align:center;break-inside:avoid}}article strong,article span,article code{{display:block}}article span{{font-size:12px;margin:4px 0 8px}}article svg{{width:100%;height:56px}}article code{{font-size:12px;margin-top:6px}}@media print{{body{{margin:0}}header button{{display:none}}main{{gap:4mm}}article{{padding:4mm}}@page{{size:A4;margin:8mm}}}}</style></head><body><header><div><h1>CHINNU barcode labels</h1><small>{scope_name} · {len(labels)} stocked selling options</small></div><button onclick="window.print()">Print labels</button></header><main>{''.join(labels) if labels else '<p>No stocked products are available.</p>'}</main></body></html>''')

@router.get(prefix+'/movements')
def movements(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id)
    statement=select(Movement)
    if branch_id is not None: statement=statement.where(Movement.branch_id==branch_id)
    result=[]
    for m in db.scalars(paging.query(db,statement.order_by(Movement.id.desc()),200)).all():
        v=db.get(Variant,m.variant_id);p=db.get(Product,v.product_id)
        result.append({**row(m),'branch_name':db.get(Branch,m.branch_id).name,'name':f'{p.name} · {v.label}'})
    return paging.result(result)

@router.post(prefix+'/inventory/change')
def inventory_change(data:StockIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.branch_id,('admin','manager','inventory'))
    if data.kind.startswith('adjust'): require(user,('admin','manager'))
    stock_quantity(db,data.variant_id,data.quantity)
    def apply():
        s=lock_stock(db,data.branch_id,[data.variant_id])[data.variant_id]
        if data.kind in ('damage','adjust_down') and available(s)<data.quantity: raise HTTPException(409,'This change would consume reserved or unavailable stock.')
        delta=data.quantity if data.kind in ('receive','adjust_up') else -data.quantity
        if data.kind=='damage': s.damaged+=data.quantity;delta=Decimal(0)
        else: s.on_hand+=delta
        db.add(Movement(branch_id=data.branch_id,variant_id=data.variant_id,delta=delta,kind=data.kind,reference='manual',reason=data.reason,actor_id=user.id))
        audit(db,user,'inventory.'+data.kind,s.id,quantity=str(data.quantity),reason=data.reason)
        return {'ok':True}
    return idempotent(db,user,'inventory.change',idempotency_key,data.model_dump(mode='json'),apply)
