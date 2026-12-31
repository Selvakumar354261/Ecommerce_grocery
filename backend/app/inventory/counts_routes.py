"""Stock counts and their approval."""
from ..core.common import *

router=APIRouter()

@router.get(prefix+'/stock-counts')
def count_list(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id)
    statement=select(CountRequest)
    if branch_id is not None:statement=statement.where(CountRequest.branch_id==branch_id)
    return paging.result([{**row(c),'branch_name':db.get(Branch,c.branch_id).name,'name':db.get(Variant,c.variant_id).label,'sku':db.get(Variant,c.variant_id).sku} for c in db.scalars(paging.query(db,statement.order_by(CountRequest.id.desc()),100)).all()])

@router.post(prefix+'/stock-counts')
def count_create(data:CountIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.branch_id,('admin','manager','inventory'));stock_quantity(db,data.variant_id,data.counted_quantity)
    def apply():
        s=lock_stock(db,data.branch_id,[data.variant_id])[data.variant_id]
        c=CountRequest(**data.model_dump(),system_quantity=s.on_hand,actor_id=user.id)
        db.add(c);db.flush();audit(db,user,'count.submit',c.id)
        return {'id':c.id}
    return idempotent(db,user,'count.create',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/stock-counts/{ident}/approve')
def count_approve(ident:int,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    c=get_or_404(db,CountRequest,ident,True);scope(user,c.branch_id,('admin','manager'))
    def apply():
        if c.actor_id==user.id:raise HTTPException(403,'Another authorised manager must approve your count.')
        if c.status!='pending':raise HTTPException(409,'This count is no longer pending.')
        s=lock_stock(db,c.branch_id,[c.variant_id])[c.variant_id]
        if s.on_hand!=c.system_quantity:raise HTTPException(409,'Stock moved since this count. Reject it and submit a fresh count.')
        if c.counted_quantity<s.reserved+s.damaged:raise HTTPException(409,'Count cannot consume reserved or damaged stock. Resolve reservations first.')
        delta=c.counted_quantity-s.on_hand;s.on_hand=c.counted_quantity;c.status='approved';c.approver_id=user.id
        db.add(Movement(branch_id=c.branch_id,variant_id=c.variant_id,delta=delta,kind='count_adjustment',reference=f'COUNT-{ident}',reason=c.reason,actor_id=user.id))
        audit(db,user,'count.approve',ident,delta=str(delta))
        return {'ok':True}
    return idempotent(db,user,f'count.approve.{ident}',idempotency_key,{},apply)

@router.post(prefix+'/stock-counts/{ident}/reject')
def count_reject(ident:int,user:User=UserDep,db:DBSession=DB):
    c=get_or_404(db,CountRequest,ident,True);scope(user,c.branch_id,('admin','manager'))
    if c.status!='pending':raise HTTPException(409,'This count is no longer pending.')
    c.status='rejected';c.approver_id=user.id;audit(db,user,'count.reject',ident)
    return {'ok':True}
