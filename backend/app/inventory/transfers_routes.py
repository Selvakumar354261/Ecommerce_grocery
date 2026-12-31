"""Stock transfers between branches."""
from ..core.common import *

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
