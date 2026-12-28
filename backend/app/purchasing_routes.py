"""Stock transfers, suppliers and purchases."""
from .common import *
from .cost_prices import set_cost
from .master_models import MasterLedger
from .purchase_invoices import last_prices, link_products

router=APIRouter()

@router.get(prefix+'/transfers')
def transfer_list(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin','manager','inventory'))
    q=select(Transfer)
    if user.role!='admin': q=q.where(or_(Transfer.source_id==user.branch_id,Transfer.target_id==user.branch_id))
    elif branch_id is not None: q=q.where(or_(Transfer.source_id==branch_id,Transfer.target_id==branch_id))
    result=[]
    for t in db.scalars(paging.query(db,q.order_by(Transfer.id.desc()),200)).all():
        v=db.get(Variant,t.variant_id);p=db.get(Product,v.product_id)
        result.append({**row(t),'source':db.get(Branch,t.source_id).name,'target':db.get(Branch,t.target_id).name,'name':f'{p.name} · {v.label}'})
    return paging.result(result)

@router.post(prefix+'/transfers')
def transfer_create(data:TransferIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.source_id,('admin','manager','inventory'))
    if data.source_id==data.target_id: raise HTTPException(422,'Choose a different destination.')
    get_or_404(db,Branch,data.target_id)
    stock_quantity(db,data.variant_id,data.quantity)
    def apply():
        s=lock_stock(db,data.source_id,[data.variant_id])[data.variant_id]
        if available(s)<data.quantity: raise HTTPException(409,'Insufficient available source stock.')
        t=Transfer(**data.model_dump(),actor_id=user.id);db.add(t);db.flush();s.on_hand-=data.quantity
        db.add(Movement(branch_id=data.source_id,variant_id=data.variant_id,delta=-data.quantity,kind='transfer_dispatch',reference=f'TR-{t.id}',actor_id=user.id))
        audit(db,user,'transfer.dispatch',t.id)
        return {'id':t.id}
    return idempotent(db,user,'transfer.create',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/transfers/{ident}/receive')
def transfer_receive(ident:int,data:QuantityIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    t=get_or_404(db,Transfer,ident,True);scope(user,t.target_id,('admin','manager','inventory'))
    stock_quantity(db,t.variant_id,data.quantity)
    def apply():
        if t.status=='received' or data.quantity>t.quantity-t.received: raise HTTPException(409,'Received quantity exceeds stock in transit.')
        s=lock_stock(db,t.target_id,[t.variant_id])[t.variant_id]
        s.on_hand+=data.quantity;t.received+=data.quantity
        if t.received==t.quantity:t.status='received'
        db.add(Movement(branch_id=t.target_id,variant_id=t.variant_id,delta=data.quantity,kind='transfer_receive',reference=f'TR-{ident}',actor_id=user.id))
        audit(db,user,'transfer.receive',ident,quantity=str(data.quantity))
        return {'ok':True}
    return idempotent(db,user,f'transfer.receive.{ident}',idempotency_key,data.model_dump(mode='json'),apply)

@router.get(prefix+'/suppliers')
def supplier_list(user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager','inventory'))
    counts=dict(db.execute(select(SupplierProduct.supplier_id,func.count()).group_by(SupplierProduct.supplier_id)).all())
    bought=select(Purchase.supplier_id,func.max(Purchase.created_at)).where(Purchase.received>0,Purchase.status!='cancelled').group_by(Purchase.supplier_id)
    if user.role!='admin':bought=bought.where(Purchase.branch_id==user.branch_id)
    last=dict(db.execute(bought).all())
    gstins=dict(db.execute(select(MasterLedger.supplier_id,MasterLedger.gstin).where(MasterLedger.supplier_id.is_not(None))).all())
    return [{**row(s),'gstin':gstins.get(s.id) or '','products':counts.get(s.id,0),'last_purchase':last.get(s.id)} for s in db.scalars(select(Supplier).order_by(Supplier.name)).all()]

@router.get(prefix+'/suppliers/{ident}/products')
def supplier_products(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager','inventory'));get_or_404(db,Supplier,ident);paid=last_prices(db,user,ident)
    rows=db.execute(select(Variant,Product).join(SupplierProduct,SupplierProduct.variant_id==Variant.id).join(Product,Product.id==Variant.product_id).where(SupplierProduct.supplier_id==ident).order_by(Product.name,Variant.id)).all()
    return [{'variant_id':v.id,'name':p.name,'label':v.label,'unit':v.unit,'price':str(v.price),'available':p.active and v.active,
        'last_price':str(paid[v.id][0]) if v.id in paid else None,'last_bought':paid[v.id][1] if v.id in paid else None} for v,p in rows]

@router.post(prefix+'/suppliers/{ident}/products')
def supplier_products_add(ident:int,data:SupplierProductsIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager'));get_or_404(db,Supplier,ident);wanted=set(data.variant_ids)
    if len(set(db.scalars(select(Variant.id).where(Variant.id.in_(wanted))).all()))!=len(wanted):raise HTTPException(404,'A product was not found. Refresh and try again.')
    link_products(db,ident,wanted);audit(db,user,'supplier.products_add',ident,variants=sorted(wanted))
    return {'ok':True}

@router.delete(prefix+'/suppliers/{ident}/products/{variant_id}')
def supplier_products_remove(ident:int,variant_id:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager'))
    db.execute(delete(SupplierProduct).where(SupplierProduct.supplier_id==ident,SupplierProduct.variant_id==variant_id));audit(db,user,'supplier.product_remove',ident,variant=variant_id)
    return {'ok':True}

@router.post(prefix+'/suppliers')
def supplier_create(data:SupplierIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));s=Supplier(**data.model_dump(exclude={'details'}));db.add(s);db.flush();save_party_details(db,user,data.details,supplier=s);audit(db,user,'supplier.create',s.id)
    return row(s)

@router.get(prefix+'/admin/suppliers/{ident}')
def supplier_detail(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));supplier=get_or_404(db,Supplier,ident)
    return {**row(supplier),'details':party_details(db,party_for(db,supplier=supplier))}

@router.put(prefix+'/admin/suppliers/{ident}')
def supplier_update(ident:int,data:SupplierIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));supplier=get_or_404(db,Supplier,ident,True)
    for name,value in data.model_dump(exclude={'details'}).items():setattr(supplier,name,value)
    save_party_details(db,user,data.details,supplier=supplier);audit(db,user,'supplier.update',supplier.id)
    return row(supplier)

@router.get(prefix+'/purchases')
def purchases(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin','manager','inventory'));q=select(Purchase)
    if user.role!='admin':q=q.where(Purchase.branch_id==user.branch_id)
    elif branch_id is not None:q=q.where(Purchase.branch_id==branch_id)
    result=[]
    for x in db.scalars(paging.query(db,q.order_by(Purchase.id.desc()),200)).all():
        v=db.get(Variant,x.variant_id);p=db.get(Product,v.product_id)
        profit=money(v.price-x.unit_cost);margin=money((profit/v.price)*100) if v.price else Decimal(0)
        result.append({**row(x),'branch_name':db.get(Branch,x.branch_id).name,'name':f'{p.name} · {v.label}','supplier':db.get(Supplier,x.supplier_id).name,'selling_price':format(money(v.price),'.2f'),'profit_per_unit':format(profit,'.2f'),'margin_percent':format(margin,'.2f')})
    return paging.result(result)

@router.post(prefix+'/purchases')
def purchase_create(data:PurchaseIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.branch_id,('admin','manager'));get_or_404(db,Supplier,data.supplier_id);get_or_404(db,Variant,data.variant_id)
    stock_quantity(db,data.variant_id,data.quantity)
    def apply():
        p=Purchase(**data.model_dump());db.add(p);db.flush();link_products(db,p.supplier_id,[p.variant_id]);audit(db,user,'purchase.create',p.id)
        return {'id':p.id}
    return idempotent(db,user,'purchase.create',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/purchases/order')
def purchase_order(data:PurchaseOrderIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    """Several products from one supplier at once. Either all are ordered or none."""
    scope(user,data.branch_id,('admin','manager'));get_or_404(db,Supplier,data.supplier_id);get_or_404(db,Branch,data.branch_id)
    ids=[x.variant_id for x in data.items]
    if len(set(ids))!=len(ids):raise HTTPException(422,'A product is in the order twice.')
    for x in data.items:stock_quantity(db,x.variant_id,x.quantity)
    def apply():
        made=[Purchase(supplier_id=data.supplier_id,branch_id=data.branch_id,**x.model_dump()) for x in data.items];db.add_all(made);db.flush()
        link_products(db,data.supplier_id,ids)
        for p in made:audit(db,user,'purchase.create',p.id)
        return {'ids':[p.id for p in made]}
    return idempotent(db,user,'purchase.order',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/purchases/{ident}/cancel')
def purchase_cancel(ident:int,user:User=UserDep,db:DBSession=DB):
    p=get_or_404(db,Purchase,ident,True);scope(user,p.branch_id,('admin','manager'))
    if p.status!='ordered' or p.received>0:raise HTTPException(409,'Only an order with nothing received yet can be cancelled.')
    p.status='cancelled';audit(db,user,'purchase.cancel',ident)
    return {'ok':True}

@router.post(prefix+'/purchases/{ident}/receive')
def purchase_receive(ident:int,data:PurchaseReceiveIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    p=get_or_404(db,Purchase,ident,True);scope(user,p.branch_id,('admin','manager','inventory'))
    stock_quantity(db,p.variant_id,data.quantity)
    def apply():
        if p.status=='cancelled':raise HTTPException(409,'This order was cancelled.')
        if data.quantity>p.quantity-p.received: raise HTTPException(409,'Received quantity exceeds outstanding quantity.')
        if p.received>0 and data.unit_cost!=p.unit_cost: raise HTTPException(409,'Buying price cannot change after a partial receipt. Create a separate purchase for stock at a different price.')
        p.unit_cost=money(data.unit_cost)
        s=lock_stock(db,p.branch_id,[p.variant_id])[p.variant_id];s.on_hand+=data.quantity;p.received+=data.quantity
        if p.received==p.quantity:p.status='received'
        db.add(Movement(branch_id=p.branch_id,variant_id=p.variant_id,delta=data.quantity,kind='purchase_receive',reference=f'PO-{ident}',actor_id=user.id))
        # The latest price paid becomes the product's cost price.
        set_cost(db,user,get_or_404(db,Variant,p.variant_id,True),p.unit_cost,f'PO-{ident}')
        audit(db,user,'purchase.receive',ident,quantity=str(data.quantity),unit_cost=str(p.unit_cost))
        return {'ok':True,'unit_cost':str(p.unit_cost)}
    return idempotent(db,user,f'purchase.receive.{ident}',idempotency_key,data.model_dump(mode='json'),apply)
