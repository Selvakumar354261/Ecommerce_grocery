"""Driver app endpoints and delivery management."""
from ..core.common import *

router=APIRouter()

@router.get(prefix+'/delivery/orders')
def delivery_orders(user:User=UserDep,db:DBSession=DB):
    require(user,('delivery',))
    rows=db.scalars(select(Order).where(Order.assigned_delivery_user_id==user.id,Order.method=='delivery',Order.status.in_(('ready','dispatched'))).order_by(Order.delivery_assigned_at,Order.id)).all()
    return [order_view(db,order,user) for order in rows]

@router.get(prefix+'/delivery/profile')
def delivery_profile(user:User=UserDep,db:DBSession=DB):
    require(user,('delivery',))
    branch=db.get(Branch,user.branch_id) if user.branch_id else None
    base=select(func.count()).select_from(Order).where(Order.assigned_delivery_user_id==user.id,Order.method=='delivery')
    return {'name':user.name,'email':user.email,'phone':user.phone,'branch_name':branch.name if branch else None,
        'completed':db.scalar(base.where(Order.status=='completed')),
        'active':db.scalar(base.where(Order.status.in_(('ready','dispatched')))),
        'failed_attempts':db.scalar(select(func.count()).select_from(OrderEvent).where(OrderEvent.actor_id==user.id,OrderEvent.status=='delivery_failed'))}

@router.get(prefix+'/delivery/history')
def delivery_history(status:str=Query(default='all',pattern='^(all|completed|cancelled|rejected)$'),page:int=Query(default=1,ge=1),user:User=UserDep,db:DBSession=DB):
    require(user,('delivery',))
    query=select(Order).where(Order.assigned_delivery_user_id==user.id,Order.method=='delivery',Order.status.in_(('completed','cancelled','rejected')))
    if status!='all':query=query.where(Order.status==status)
    total=db.scalar(select(func.count()).select_from(query.subquery()))
    orders=db.scalars(query.order_by(Order.id.desc()).offset((page-1)*20).limit(20)).all()
    return {'items':[order_view(db,o,user) for o in orders],'total':total,'page':page,'page_size':20}

@router.post(prefix+'/delivery/orders/{ident}/start')
def delivery_start(ident:int,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    require(user,('delivery',))
    def apply():
        order=get_or_404(db,Order,ident,True)
        if order.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
        if order.status!='ready':raise HTTPException(409,'This order is not ready to start delivery.')
        if not order.reserved_active:raise HTTPException(409,'Reserved stock is no longer active.')
        items=db.scalars(select(OrderItem).where(OrderItem.order_id==order.id)).all();stocks=lock_stock(db,order.branch_id,[x.variant_id for x in items])
        for item in items:
            stock=stocks[item.variant_id];stock.on_hand-=item.quantity;stock.reserved-=item.quantity
            db.add(Movement(branch_id=order.branch_id,variant_id=item.variant_id,delta=-item.quantity,kind='order_fulfilment',reference=f'ORD-{order.id}',actor_id=user.id))
        order.reserved_active=False;order.status='dispatched'
        db.add(OrderEvent(order_id=order.id,status='dispatched',actor_id=user.id,note='Delivery person started the trip.'))
        audit(db,user,'delivery.start',order.id);return order_view(db,order,user)
    # The mobile app reuses one key per order, so each approved retry needs its own operation.
    retries=db.scalar(select(func.count()).select_from(OrderEvent).where(OrderEvent.order_id==ident,OrderEvent.status=='delivery_retry'))
    operation=f'delivery.start.{ident}'+(f'.retry{retries}' if retries else '')
    return idempotent(db,user,operation,idempotency_key,{},apply)

@router.post(prefix+'/delivery/orders/{ident}/complete')
def delivery_complete(ident:int,data:DeliveryCompleteIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    require(user,('delivery',))
    def apply():
        order=get_or_404(db,Order,ident,True)
        if order.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
        if order.status!='dispatched':raise HTTPException(409,'Start this delivery before completing it.')
        if not secrets.compare_digest(order.pickup_code,data.otp):raise HTTPException(422,'Enter the correct customer delivery OTP.')
        if order.payment_status!='paid':raise HTTPException(409,'Record cash collection before completing delivery.')
        order.status='completed';db.add(OrderEvent(order_id=order.id,status='completed',actor_id=user.id,note='Delivered after customer OTP verification.'))
        audit(db,user,'delivery.complete',order.id);return {'id':order.id,'status':'completed'}
    return idempotent(db,user,f'delivery.complete.{ident}',idempotency_key,data.model_dump(),apply)

@router.post(prefix+'/delivery/orders/{ident}/failed')
def delivery_failed(ident:int,data:DeliveryFailureIn,user:User=UserDep,db:DBSession=DB):
    require(user,('delivery',));order=get_or_404(db,Order,ident,True)
    if order.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
    if order.status!='dispatched':raise HTTPException(409,'Only an active delivery can be marked unsuccessful.')
    reason=data.reason.strip();db.add(OrderEvent(order_id=order.id,status='delivery_failed',actor_id=user.id,note=reason));audit(db,user,'delivery.failed',order.id,reason=reason)
    return {'ok':True}

@router.post(prefix+'/delivery/orders/{ident}/location')
def delivery_location(ident:int,data:DeliveryLocationIn,user:User=UserDep,db:DBSession=DB):
    require(user,('delivery',));order=get_or_404(db,Order,ident,True)
    if order.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
    if order.status!='dispatched':raise HTTPException(409,'Location sharing is available only during an active delivery.')
    order.driver_latitude=Decimal(str(data.latitude));order.driver_longitude=Decimal(str(data.longitude));order.driver_location_updated_at=now()
    return {'ok':True,'updated_at':order.driver_location_updated_at}

@router.get(prefix+'/orders/{ident}/tracking')
def order_tracking(ident:int,user:User=UserDep,db:DBSession=DB):
    order=get_or_404(db,Order,ident)
    if order.method!='delivery':raise HTTPException(409,'Tracking is available only for delivery orders.')
    if user.role=='delivery':
        if order.assigned_delivery_user_id!=user.id:raise HTTPException(404,'Delivery not found.')
    else:scope(user,order.branch_id,('admin','manager'))
    driver=db.get(User,order.assigned_delivery_user_id) if order.assigned_delivery_user_id else None
    return {'id':order.id,'number':f'ORD-{order.id:06d}','status':order.status,'display_status':order_view(db,order,user)['display_status'],'branch_name':db.get(Branch,order.branch_id).name,'driver_name':driver.name if driver else None,'destination_latitude':str(order.latitude) if order.latitude is not None else None,'destination_longitude':str(order.longitude) if order.longitude is not None else None,'driver_latitude':str(order.driver_latitude) if order.driver_latitude is not None else None,'driver_longitude':str(order.driver_longitude) if order.driver_longitude is not None else None,'location_updated_at':order.driver_location_updated_at,'events':[row(x) for x in db.scalars(select(OrderEvent).where(OrderEvent.order_id==order.id).order_by(OrderEvent.id)).all()]}

@router.get(prefix+'/delivery/operations')
def delivery_operations(branch_id:int|None=Query(default=None,gt=0),driver_id:int|None=Query(default=None,gt=0),status:str='all',from_date:Date|None=None,to_date:Date|None=None,search:str=Query(default='',max_length=100),page:int=Query(default=1,ge=1),page_size:int=Query(default=25,ge=1,le=100),user:User=UserDep,db:DBSession=DB):
    return operations_report(db,user,branch_id,driver_id,status,from_date,to_date,search,page,page_size)

@router.get(prefix+'/delivery/operations/{ident}')
def delivery_operations_detail(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager'))
    order=get_or_404(db,Order,ident)
    report=operations_detail(db,user,order)
    return {**order_view(db,order,user),**report}

@router.get(prefix+'/delivery/management')
def delivery_management(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin','manager'))
    if user.role=='manager':branch_id=user.branch_id
    q=select(Order).where(Order.method=='delivery',Order.status.in_(('ready','dispatched','completed')))
    if branch_id:q=q.where(Order.branch_id==branch_id)
    result=[]
    for order in db.scalars(paging.query(db,q.order_by(Order.id.desc()),200)).all():
        customer=db.get(User,order.user_id);driver=db.get(User,order.assigned_delivery_user_id) if order.assigned_delivery_user_id else None
        result.append({'id':order.id,'number':f'ORD-{order.id:06d}','branch_name':db.get(Branch,order.branch_id).name,'customer_name':customer.name,'customer_phone':order.phone,'address':order.address,'destination_latitude':str(order.latitude) if order.latitude is not None else None,'destination_longitude':str(order.longitude) if order.longitude is not None else None,'status':order.status,'driver_name':driver.name if driver else None,'assigned_at':order.delivery_assigned_at,'driver_latitude':str(order.driver_latitude) if order.driver_latitude is not None else None,'driver_longitude':str(order.driver_longitude) if order.driver_longitude is not None else None,'location_updated_at':order.driver_location_updated_at,'created_at':order.created_at})
    return paging.result(result)
