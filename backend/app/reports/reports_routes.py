"""Settings, dashboard, exports and audit."""
from ..core.common import *

router=APIRouter()

@router.get(prefix+'/admin/settings/reservations')
def reservation_settings(user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    return {'reservation_hours':reservation_hours(db)}

@router.put(prefix+'/admin/settings/reservations')
def reservation_settings_update(data:ReservationSettingsIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    setting=db.get(SystemSetting,'reservation_hours')
    if setting:
        setting.value=str(data.reservation_hours);setting.updated_by=user.id;setting.updated_at=now()
    else:
        db.add(SystemSetting(key='reservation_hours',value=str(data.reservation_hours),updated_by=user.id))
    audit(db,user,'settings.reservation.update','reservation_hours',hours=data.reservation_hours)
    return {'reservation_hours':data.reservation_hours}

@router.post(prefix+'/admin/users/{ident}/toggle')
def staff_toggle(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));u=get_or_404(db,User,ident)
    if u.role=='admin':raise HTTPException(409,'Administrator accounts cannot be disabled here.')
    u.active=not u.active;audit(db,user,'user.active',ident,active=u.active)
    return {'ok':True}

@router.get(prefix+'/dashboard')
def dashboard(branch_id:int|None=None,days:int=Query(7,ge=7,le=30),start:Date|None=None,end:Date|None=None,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager'))
    if user.role!='admin': branch_id=user.branch_id
    def scoped(statement,column):return statement.where(column==branch_id) if branch_id else statement
    def india_day(column):return func.date(func.timezone(literal_column("'Asia/Kolkata'"),column))
    zero=Decimal(0)
    completed=case((Order.status=='completed',Order.total),else_=0)
    sales_count,sale_net=db.execute(scoped(select(func.count(),func.coalesce(func.sum(Sale.total-Sale.refunded),0)).select_from(Sale),Sale.branch_id)).one()
    # Refunds include the value of exchanged goods, so replacements must be added back.
    replaced=db.scalar(scoped(select(func.coalesce(func.sum(ReturnExchange.replacement_total),0)).join(Sale,Sale.id==ReturnExchange.sale_id),Sale.branch_id))
    orders_count,online_sales,pending=db.execute(scoped(select(func.count(),func.coalesce(func.sum(completed),0),func.coalesce(func.sum(case((Order.status.not_in(('completed','cancelled')),1),else_=0)),0)).select_from(Order),Order.branch_id)).one()
    free=Stock.on_hand-Stock.reserved-Stock.damaged
    low_stock=db.scalar(scoped(select(func.count()).select_from(Stock).where(free<=Stock.reorder),Stock.branch_id))
    low_items=db.execute(scoped(select(Product.name,Variant.label,Variant.unit,Branch.name,free,Stock.reorder).select_from(Stock).join(Variant,Variant.id==Stock.variant_id).join(Product,Product.id==Variant.product_id).join(Branch,Branch.id==Stock.branch_id).where(free<=Stock.reorder),Stock.branch_id).order_by(free-Stock.reorder,Product.name,Stock.id).limit(5)).all()
    india=timezone(timedelta(hours=5,minutes=30))
    today=now().astimezone(india).date();first,last=today-timedelta(days=days-1),today
    if start or end:
        if not start or not end:raise HTTPException(422,'Choose both a start date and an end date.')
        if start>end:raise HTTPException(422,'The start date must not be after the end date.')
        if end>today:raise HTTPException(422,'Choose dates up to today.')
        if start.year<2000 or (end-start).days>365:raise HTTPException(422,'Choose a period of up to one year.')
        first,last,days=start,end,(end-start).days+1
    earlier=first-timedelta(days=days)
    def midnight(day):return datetime.combine(day,time.min,india)
    def daily(value,model,source=None):
        """(day, branch) -> (amount, number of rows), from the period before this one up to today."""
        day=india_day(model.created_at)
        statement=select(day,model.branch_id,func.sum(value),func.count()).select_from(model if source is None else source)
        return {(x[0],x[1]):(x[2],x[3]) for x in db.execute(scoped(statement,model.branch_id).where(model.created_at>=midnight(earlier)).group_by(day,model.branch_id))}
    bills=daily(Sale.total-Sale.refunded,Sale)
    # Like refunds, replacements belong to the day of the original bill.
    replacements=daily(ReturnExchange.replacement_total,Sale,ReturnExchange.__table__.join(Sale.__table__,Sale.id==ReturnExchange.sale_id))
    online=daily(completed,Order)
    pos_days,online_days,branch_totals={},{},{}
    for source,target in ((bills,pos_days),(replacements,pos_days),(online,online_days)):
        for (day,branch),(value,_) in source.items():
            target[day]=target.get(day,zero)+value
            if first<=day<=last:branch_totals[branch]=branch_totals.get(branch,zero)+value
    def total(start,end):return sum((x.get(start+timedelta(days=i),zero) for x in (pos_days,online_days) for i in range((end-start).days+1)),zero)
    trend=[{'day':day.isoformat(),'pos':pos_days.get(day,zero),'online':online_days.get(day,zero)} for day in (first+timedelta(days=i) for i in range(days))]
    # Goods handed out in exchanges are stored on the exchange, not as bill lines, so they are not ranked here.
    kept=SaleItem.quantity-SaleItem.returned
    sold=scoped(select(SaleItem.variant_id,SaleItem.name,SaleItem.unit,kept.label('quantity'),(SaleItem.line_total*kept/SaleItem.quantity).label('value')).join(Sale,Sale.id==SaleItem.sale_id).where(Sale.created_at>=midnight(first),Sale.created_at<midnight(last+timedelta(days=1)),SaleItem.quantity>0),Sale.branch_id).union_all(
        scoped(select(OrderItem.variant_id,OrderItem.name,OrderItem.unit,OrderItem.quantity,OrderItem.line_total).join(Order,Order.id==OrderItem.order_id).where(Order.created_at>=midnight(first),Order.created_at<midnight(last+timedelta(days=1)),Order.status=='completed'),Order.branch_id)).subquery()
    top=db.execute(select(func.max(Product.name),func.max(Variant.label),func.max(sold.c.unit),func.sum(sold.c.quantity),func.sum(sold.c.value)).select_from(sold).join(Variant,Variant.id==sold.c.variant_id).join(Product,Product.id==Variant.product_id).group_by(sold.c.variant_id).having(func.sum(sold.c.value)>0).order_by(func.sum(sold.c.value).desc(),sold.c.variant_id).limit(5)).all()
    branches=[] if branch_id else [{'id':x.id,'name':x.name,'total':branch_totals.get(x.id,zero)} for x in db.execute(select(Branch.id,Branch.name))]
    branches.sort(key=lambda x:(-x['total'],x['name']))
    pos_sales=sale_net+replaced
    spent=db.scalar(scoped(select(func.coalesce(func.sum(Expense.amount),0)).where(Expense.removed_at==None,Expense.spent_on>=first,Expense.spent_on<=last),Expense.branch_id))
    return {'net_sales':pos_sales+online_sales,'pos_sales':pos_sales,'online_sales':online_sales,'pending_orders':pending,'low_stock':low_stock,'trend':trend,'sales_count':sales_count,'orders_count':orders_count,
        'today_sales':total(today,today),'yesterday_sales':total(today-timedelta(days=1),today-timedelta(days=1)),'today_bills':sum(count for (day,_),(_,count) in bills.items() if day==today),
        'period_sales':total(first,last),'previous_sales':total(earlier,first-timedelta(days=1)),
        'period_expenses':spent,
        'top_products':[{'name':name,'label':label,'unit':unit,'quantity':amount,'total':value.quantize(Decimal('0.01'))} for name,label,unit,amount,value in top],
        'low_items':[{'name':name,'label':label,'unit':unit,'branch':branch,'available':left,'reorder':limit} for name,label,unit,branch,left,limit in low_items],
        'branch_sales':branches}

@router.get(prefix+'/reports/sales.csv')
def report(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager'))
    if user.role!='admin':branch_id=user.branch_id
    out=io.StringIO();writer=csv.writer(out);writer.writerow(['channel','number','branch','date_utc','gross','refund','net','status','exchange_value'])
    exchanged=dict(db.execute(select(ReturnExchange.sale_id,func.sum(ReturnExchange.replacement_total)).group_by(ReturnExchange.sale_id)).all())
    for cls,channel in ((Sale,'POS'),(Order,'Online')):
        q=select(cls)
        if branch_id:q=q.where(cls.branch_id==branch_id)
        for x in db.scalars(q.order_by(cls.id)).all():
            refund=x.refunded if cls==Sale else 0
            exchange=exchanged.get(x.id,Decimal(0)) if cls==Sale else Decimal(0)
            net=x.total-refund+exchange if cls==Sale or x.status=='completed' else 0
            writer.writerow([channel,x.id,x.branch_id,x.created_at.isoformat(),x.total,refund,net,'completed' if cls==Sale else x.status,exchange])
    return Response(out.getvalue(),media_type='text/csv',headers={'Content-Disposition':'attachment; filename="chinnu-sales.csv"'})

@router.get(prefix+'/admin/audit')
def audit_list(user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin',))
    return paging.result([row(x) for x in db.scalars(paging.query(db,select(Audit).order_by(Audit.id.desc()),200)).all()])
