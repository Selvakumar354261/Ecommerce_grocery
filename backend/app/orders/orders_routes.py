"""Online order queue, transitions, payment and assignment."""
from pydantic import BaseModel, ConfigDict
from ..core.common import *

router=APIRouter()

class OnlineIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    accepting_orders:bool

@router.get(prefix+'/online/branches')
def online_branches(user:User=UserDep,db:DBSession=DB):
    """Which branches take online orders, and what customers can really buy from each."""
    require(user,('admin','manager'))
    q=select(Branch).where(Branch.active==True).order_by(Branch.id)
    if user.role!='admin':q=q.where(Branch.id==user.branch_id)
    goods=dict(db.execute(select(Stock.branch_id,func.count(func.distinct(Variant.product_id))).join(Variant,Variant.id==Stock.variant_id).join(Product,Product.id==Variant.product_id)
        .where(Product.active==True,Variant.active==True,Stock.on_hand-Stock.reserved-Stock.damaged>=Variant.min_qty).group_by(Stock.branch_id)).all())
    drivers=dict(db.execute(select(User.branch_id,func.count()).where(User.role=='delivery',User.active==True).group_by(User.branch_id)).all())
    return [{'id':b.id,'name':b.name,'accepting_orders':b.accepting_orders,'products':goods.get(b.id,0),'delivery_people':drivers.get(b.id,0)} for b in db.scalars(q)]

@router.put(prefix+'/online/branches/{ident}')
def online_switch(ident:int,data:OnlineIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));branch=get_or_404(db,Branch,ident,True)
    if branch.accepting_orders!=data.accepting_orders:
        branch.accepting_orders=data.accepting_orders
        audit(db,user,'branch.online_orders',ident,accepting_orders=data.accepting_orders)
    return {'id':branch.id,'accepting_orders':branch.accepting_orders}

@router.get(prefix+'/orders')
def orders(branch_id:int|None=None,status:str=Query(default='all',pattern='^(all|active|approval_pending|placed|confirmed|preparing|ready|dispatched|completed|rejected|cancelled)$'),user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    q=select(Order)
    if user.role=='customer': q=q.where(Order.user_id==user.id)
    else:
        require(user,('admin','manager'))
        if user.role!='admin': q=q.where(Order.branch_id==user.branch_id)
        elif branch_id: q=q.where(Order.branch_id==branch_id)
    last_status=select(OrderEvent.status).where(OrderEvent.order_id==Order.id).order_by(OrderEvent.id.desc()).limit(1).correlate(Order).scalar_subquery()
    last_role=select(User.role).select_from(OrderEvent).outerjoin(User,OrderEvent.actor_id==User.id).where(OrderEvent.order_id==Order.id).order_by(OrderEvent.id.desc()).limit(1).correlate(Order).scalar_subquery()
    display=case(((Order.status=='cancelled')&or_(last_status=='rejected',last_role.in_(('admin','manager'))),'rejected'),else_=Order.status)
    counts={}
    if paging.page is not None:
        scoped=q.add_columns(display.label('display_status')).subquery()
        counts=dict(db.execute(select(scoped.c.display_status,func.count()).group_by(scoped.c.display_status)).all())
        counts['all']=sum(counts.values());counts['active']=counts['all']-sum(counts.get(x,0) for x in ('completed','cancelled','rejected'))
    if status=='active':q=q.where(display.not_in(('completed','cancelled','rejected')))
    elif status!='all':q=q.where(display==status)
    q=paging.query(db,q.order_by(case((Order.status=='approval_pending',0),else_=1),Order.id.desc()),200)
    return paging.result([order_view(db,o,user) for o in db.scalars(q).all()],counts=counts)

@router.get(prefix+'/orders/{ident}')
def order_detail(ident:int,user:User=UserDep,db:DBSession=DB):
    o=get_or_404(db,Order,ident)
    if user.role=='customer':
        if o.user_id!=user.id: raise HTTPException(404,'Order not found.')
    elif user.role=='delivery':
        if o.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
    else: scope(user,o.branch_id,('admin','manager'))
    return order_view(db,o,user)

@router.post(prefix+'/orders/{ident}/transition')
def order_transition(ident:int,data:TransitionIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    return idempotent(db,user,f'order.transition.{ident}',idempotency_key,data.model_dump(),lambda:transition(db,user,ident,data))

@router.get(prefix+'/orders/{ident}/vehicles')
def vehicles_for_order(ident:int,user:User=UserDep,db:DBSession=DB):
    """Vehicles that can take this order, each with the charge the customer would pay."""
    from ..delivery.charges import order_vehicles
    order=get_or_404(db,Order,ident);scope(user,order.branch_id,('admin','manager'))
    return order_vehicles(db,order) if order.method=='delivery' else []

@router.put(prefix+'/orders/{ident}/vehicle')
def order_vehicle(ident:int,data:OrderVehicleIn,user:User=UserDep,db:DBSession=DB):
    from ..delivery.charges import change_vehicle
    order=get_or_404(db,Order,ident,True);scope(user,order.branch_id,('admin','manager'))
    change_vehicle(db,user,order,data.vehicle_type_id)
    return order_view(db,order,user)

@router.post(prefix+'/orders/{ident}/payment')
def record_payment(ident:int,data:OrderPaymentIn,user:User=UserDep,db:DBSession=DB):
    order=collection_order(db,user,ident,True)
    return record_collection(db,user,order,data)

@router.post(prefix+'/orders/{ident}/payment/preview')
def preview_order_payment(ident:int,data:OrderPaymentIn,user:User=UserDep,db:DBSession=DB):
    order=collection_order(db,user,ident)
    if order.payment_status=='paid':raise HTTPException(409,'Payment is already recorded. Refresh this order.')
    return settlement_quote(order,data)

@router.get(prefix+'/delivery/staff')
def delivery_staff(branch_id:int,user:User=UserDep,db:DBSession=DB):
    scope(user,branch_id,('admin','manager'))
    return [user_view(x) for x in db.scalars(select(User).where(User.role=='delivery',User.branch_id==branch_id,User.active==True).order_by(User.name)).all()]

@router.post(prefix+'/orders/{ident}/assign-delivery')
def assign_delivery(ident:int,data:DeliveryAssignmentIn,user:User=UserDep,db:DBSession=DB):
    order=get_or_404(db,Order,ident,True);scope(user,order.branch_id,('admin','manager'))
    if order.method!='delivery' or order.status!='ready':raise HTTPException(409,'Only ready delivery orders can be assigned.')
    driver=get_or_404(db,User,data.delivery_user_id)
    if driver.role!='delivery' or not driver.active or driver.branch_id!=order.branch_id:raise HTTPException(422,'Select an active delivery person assigned to this branch.')
    if order.assigned_delivery_user_id==driver.id:return order_view(db,order,user)
    order.assigned_delivery_user_id=driver.id;order.delivery_assigned_at=now()
    db.add(OrderEvent(order_id=order.id,status='delivery_assigned',actor_id=user.id,note=f'Assigned to {driver.name}.'))
    audit(db,user,'order.delivery.assign',order.id,delivery_user_id=driver.id)
    return order_view(db,order,user)
