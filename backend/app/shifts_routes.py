"""Cashier shifts and stock counts."""
from .common import *

router=APIRouter()

@router.get(prefix+'/shifts/open-state')
def shift_open_state(branch_id:int=Query(gt=0),user:User=UserDep,db:DBSession=DB):
    scope(user,branch_id,('admin','manager','cashier'))
    ident=db.scalar(select(Shift.id).where(Shift.actor_id==user.id,Shift.branch_id==branch_id,Shift.closed_at==None))
    return {'open':ident is not None,'id':ident}

@router.get(prefix+'/shifts')
def shifts(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id,('admin','manager','cashier'))
    q=select(Shift)
    if branch_id is not None:q=q.where(Shift.branch_id==branch_id)
    if user.role=='cashier':q=q.where(Shift.actor_id==user.id)
    result=[]
    for s in db.scalars(paging.query(db,q.order_by(Shift.id.desc()),100)).all():
        totals={method:db.scalar(select(func.coalesce(func.sum(SalePayment.amount),0)).join(Sale,Sale.id==SalePayment.sale_id).where(Sale.shift_id==s.id,SalePayment.method==method))+db.scalar(select(func.coalesce(func.sum(ReturnExchange.amount_due-ReturnExchange.refund_due),0)).where(ReturnExchange.shift_id==s.id,ReturnExchange.settlement_method==method)) for method in ('cash','card','upi')}
        cashier=db.get(User,s.actor_id).name
        system=f"{s.system_info or 'System not recorded'} · IP {s.client_ip or 'not recorded'}"
        result.append({**row(s),'branch_name':db.get(Branch,s.branch_id).name,'cashier':f'{cashier} — {system}','current_expected':format(money(s.opening_cash+totals['cash']),'.2f'),'current_expected_card':format(money(totals['card']),'.2f'),'current_expected_upi':format(money(totals['upi']),'.2f')})
    return paging.result(result)

@router.post(prefix+'/shifts/open')
def shift_open(data:ShiftOpenIn,request:Request,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.branch_id,('admin','manager','cashier'))
    def apply():
        db.execute(text('SELECT pg_advisory_xact_lock(:key)'),{'key':10_000_000+user.id})
        if db.scalar(select(Shift).where(Shift.actor_id==user.id,Shift.closed_at==None)):
            raise HTTPException(409,'Close your existing cashier shift before opening another.')
        client_ip=request.headers.get('x-real-ip') or (request.client.host if request.client else None)
        system_info=system_label(request.headers.get('user-agent'))
        s=Shift(actor_id=user.id,branch_id=data.branch_id,opening_cash=data.cash,client_ip=client_ip,system_info=system_info);db.add(s);db.flush();audit(db,user,'shift.open',s.id,cash=str(data.cash),client_ip=client_ip,system_info=system_info)
        return {'id':s.id}
    return idempotent(db,user,'shift.open',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/shifts/{ident}/close')
def shift_close(ident:int,data:ShiftCloseIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    s=get_or_404(db,Shift,ident,True);scope(user,s.branch_id,('manager','cashier'))
    if s.actor_id!=user.id:raise HTTPException(403,'Only your own shift can be submitted for closure.')
    def apply():
        if s.closure_status!='open':raise HTTPException(409,'This shift has already been submitted for closure.')
        totals={method:db.scalar(select(func.coalesce(func.sum(SalePayment.amount),0)).join(Sale,Sale.id==SalePayment.sale_id).where(Sale.shift_id==s.id,SalePayment.method==method))+db.scalar(select(func.coalesce(func.sum(ReturnExchange.amount_due-ReturnExchange.refund_due),0)).where(ReturnExchange.shift_id==s.id,ReturnExchange.settlement_method==method)) for method in ('cash','card','upi')}
        s.expected_cash=s.opening_cash+totals['cash'];s.counted_cash=data.cash;s.variance=data.cash-s.expected_cash
        s.expected_card=totals['card'];s.counted_card=data.card;s.card_variance=data.card-s.expected_card
        s.expected_upi=totals['upi'];s.counted_upi=data.upi;s.upi_variance=data.upi-s.expected_upi
        shortage=any(value<0 for value in (s.variance,s.card_variance,s.upi_variance))
        reason=(data.shortage_reason or '').strip()
        if shortage and len(reason)<3:raise HTTPException(422,'Enter a reason for the payment shortage.')
        s.shortage_reason=reason or None;s.closure_requested_at=now();s.closed_at=now();s.closure_status='pending'
        audit(db,user,'shift.close_requested',s.id,counted_cash=str(data.cash),cash_variance=str(s.variance),counted_card=str(data.card),card_variance=str(s.card_variance),counted_upi=str(data.upi),upi_variance=str(s.upi_variance),shortage_reason=s.shortage_reason)
        return {'id':s.id,'closure_status':s.closure_status,'variance':format(money(s.variance),'.2f'),'card_variance':format(money(s.card_variance),'.2f'),'upi_variance':format(money(s.upi_variance),'.2f')}
    return idempotent(db,user,f'shift.close.{ident}',idempotency_key,data.model_dump(mode='json'),apply)

@router.post(prefix+'/shifts/{ident}/approve-close')
def shift_approve_close(ident:int,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    s=get_or_404(db,Shift,ident,True);scope(user,s.branch_id,('admin','manager'))
    def apply():
        if s.closure_status!='pending':raise HTTPException(409,'Only a pending shift closure can be approved.')
        s.closure_status='approved';s.approved_at=now();s.approved_by=user.id
        audit(db,user,'shift.close_approved',s.id,cash_variance=str(s.variance),card_variance=str(s.card_variance),upi_variance=str(s.upi_variance),shortage_reason=s.shortage_reason)
        return {'id':s.id,'closure_status':s.closure_status}
    return idempotent(db,user,f'shift.approve_close.{ident}',idempotency_key,{},apply)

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
