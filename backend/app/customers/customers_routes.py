"""Customer directory and history."""
from ..core.common import *

router=APIRouter()

def customer_referrals(db,mobiles):
    if not mobiles:return {}
    references=dict(db.execute(select(POSCustomer.mobile,POSCustomer.referred_by_mobile).where(POSCustomer.mobile.in_(mobiles))).all())
    referrers={mobile for mobile in references.values() if mobile}
    names=dict(db.execute(select(POSCustomer.mobile,POSCustomer.name).where(POSCustomer.mobile.in_(referrers))).all()) if referrers else {}
    if referrers:names.update(dict(db.execute(select(User.phone,User.name).where(User.role=='customer',User.phone.in_(referrers))).all()))
    counts=dict(db.execute(select(POSCustomer.referred_by_mobile,func.count(POSCustomer.id)).where(POSCustomer.referred_by_mobile.in_(mobiles)).group_by(POSCustomer.referred_by_mobile)).all())
    return {mobile:{'referred_by':{'mobile':references[mobile],'name':names.get(references[mobile],'Customer unavailable').upper()} if references.get(mobile) else None,'referring_count':counts.get(mobile,0)} for mobile in mobiles}

def customer_identity(db,mobile):
    customer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==mobile))
    account=db.scalar(select(User).where(User.role=='customer',User.phone==mobile))
    if not customer and not account:raise HTTPException(404,'Customer not found.')
    return customer,account

def customer_summary(db,mobile):
    customer,account=customer_identity(db,mobile)
    sales_rows=db.scalars(select(Sale).where(Sale.customer_mobile==mobile).order_by(Sale.id.desc())).all()
    orders_rows=db.scalars(select(Order).where(Order.user_id==account.id).order_by(Order.id.desc())).all() if account else []
    sale_ids=[sale.id for sale in sales_rows]
    exchanges=db.scalars(select(ReturnExchange).where(ReturnExchange.sale_id.in_(sale_ids))).all() if sale_ids else []
    completed_orders=[order for order in orders_rows if order.status=='completed']
    lifetime=sum((sale.total-sale.refunded for sale in sales_rows),Decimal(0))+sum((exchange.replacement_total for exchange in exchanges),Decimal(0))+sum((order.total for order in completed_orders),Decimal(0))
    methods={method:sum(sale.payment_method==method for sale in sales_rows) for method in ('cash','card','upi')}
    activity=[x.created_at for x in sales_rows]+[x.created_at for x in orders_rows]
    public_code=customer.public_code if customer else 'CUS-'+hashlib.sha256(mobile.encode()).hexdigest()[:10].upper()
    return {'id':mobile,'name':account.name if account else customer.name,'mobile':mobile,'email':account.email if account else None,'public_code':public_code,'source':'linked' if customer and account else 'online' if account else 'store','visits':len(sales_rows)+len(completed_orders),'pos_purchases':len(sales_rows),'online_orders':len(orders_rows),'lifetime_value':str(money(lifetime)),'returned_value':str(money(sum((sale.refunded for sale in sales_rows),Decimal(0)))),'exchange_count':len(exchanges),'last_visit':max(activity) if activity else None,'preferred_payment':max(methods,key=methods.get) if sales_rows else None}

@router.get(prefix+'/admin/customers')
def customers(q:str='',user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    term=q.strip().lower()
    if len(term)>100:raise HTTPException(422,'Search is too long.')
    mobiles={x for x in db.scalars(select(POSCustomer.mobile)).all() if x}
    mobiles.update(x for x in db.scalars(select(User.phone).where(User.role=='customer',User.phone!=None)).all() if x)
    results=[customer_summary(db,mobile) for mobile in mobiles]
    if term:results=[x for x in results if term in x['name'].lower() or term in x['mobile'].lower() or term in x['public_code'].lower() or term in (x['email'] or '').lower()]
    return sorted(results,key=lambda x:x['last_visit'] or now()-timedelta(days=36500),reverse=True)[:500]

@router.get(prefix+'/admin/customer-directory')
def customer_directory(q:str='',page:int=Query(default=1,ge=1),page_size:int=Query(default=50,ge=1,le=100),customer_type:str=Query(default='all',pattern='^(all|retailer|wholesaler)$'),source:str=Query(default='all',pattern='^(all|store|online|linked)$'),referral:str=Query(default='all',pattern='^(all|referred|not_referred|referring|not_referring)$'),rewards:str=Query(default='all',pattern='^(all|available|none|adjustment)$'),user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    term=q.strip().lower()
    if len(term)>100:raise HTTPException(422,'Search is too long.')
    mobiles=select(POSCustomer.mobile.label('mobile')).union(select(User.phone.label('mobile')).where(User.role=='customer',User.phone!=None)).subquery()
    statement=select(mobiles.c.mobile).select_from(mobiles).outerjoin(POSCustomer,POSCustomer.mobile==mobiles.c.mobile).outerjoin(User,(User.phone==mobiles.c.mobile)&(User.role=='customer'))
    if customer_type!='all':statement=statement.where(func.coalesce(POSCustomer.customer_type,'retailer')==customer_type)
    if source=='store':statement=statement.where(POSCustomer.id!=None,User.id==None)
    elif source=='online':statement=statement.where(POSCustomer.id==None,User.id!=None)
    elif source=='linked':statement=statement.where(POSCustomer.id!=None,User.id!=None)
    if referral=='referred':statement=statement.where(POSCustomer.referred_by_mobile!=None)
    elif referral=='not_referred':statement=statement.where(POSCustomer.referred_by_mobile==None)
    elif referral in ('referring','not_referring'):
        children=POSCustomer.__table__.alias('referral_children')
        has_referrals=select(children.c.id).where(children.c.referred_by_mobile==mobiles.c.mobile).exists()
        statement=statement.where(has_referrals if referral=='referring' else ~has_referrals)
    if rewards!='all':
        wallets=select(ReferralRewardEntry.mobile.label('mobile'),func.sum(ReferralRewardEntry.amount).label('balance')).group_by(ReferralRewardEntry.mobile).subquery()
        statement=statement.outerjoin(wallets,wallets.c.mobile==mobiles.c.mobile)
        amount=func.coalesce(wallets.c.balance,0)
        if rewards=='available':statement=statement.where(amount>0)
        elif rewards=='none':statement=statement.where(amount==0)
        else:statement=statement.where(amount<0)
    if term:
        online_code=literal('CUS-')+func.upper(func.substr(func.encode(func.sha256(func.convert_to(mobiles.c.mobile,'UTF8')),'hex'),1,10))
        statement=statement.where(or_(func.lower(func.coalesce(User.name,POSCustomer.name,'')).contains(term,autoescape=True),mobiles.c.mobile.contains(term,autoescape=True),func.lower(func.coalesce(User.email,'')).contains(term,autoescape=True),func.lower(func.coalesce(POSCustomer.public_code,online_code)).contains(term,autoescape=True)))
    total=db.scalar(select(func.count()).select_from(statement.subquery()))
    statement=statement.order_by(POSCustomer.updated_at.desc().nullslast(),POSCustomer.id.desc().nullslast(),User.id.desc().nullslast(),mobiles.c.mobile).offset((page-1)*page_size).limit(page_size)
    items=[customer_summary(db,mobile) for mobile in db.scalars(statement).all()]
    reward_totals=dict(db.execute(select(ReferralRewardEntry.mobile,func.sum(ReferralRewardEntry.amount)).where(ReferralRewardEntry.mobile.in_([item['mobile'] for item in items])).group_by(ReferralRewardEntry.mobile)).all()) if items else {}
    for item in items:
        value=money(reward_totals.get(item['mobile'],0))
        item.update(reward_balance=str(value),reward_available=str(max(Decimal(0),value)))
    customer_types=dict(db.execute(select(POSCustomer.mobile,POSCustomer.customer_type).where(POSCustomer.mobile.in_([item['mobile'] for item in items]))).all()) if items else {}
    for item in items:item['customer_type']=customer_types.get(item['mobile'],'retailer')
    referrals=customer_referrals(db,[item['mobile'] for item in items])
    for item in items:item.update(referrals[item['mobile']])
    return {'items':items,'total':total,'page':page,'page_size':page_size}

@router.get(prefix+'/admin/customers/{mobile}')
def customer_detail(mobile:str,include_history:bool=True,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    customer,account=customer_identity(db,mobile)
    result=customer_summary(db,mobile)
    result['customer_type']=customer.customer_type if customer else 'retailer'
    result.update(customer_referrals(db,[mobile])[mobile])
    referred=select(POSCustomer.mobile,func.coalesce(User.name,POSCustomer.name).label('name'),POSCustomer.customer_type,POSCustomer.created_at).outerjoin(User,(User.phone==POSCustomer.mobile)&(User.role=='customer')).where(POSCustomer.referred_by_mobile==mobile).order_by(POSCustomer.created_at.desc(),POSCustomer.id.desc()).limit(200)
    result['referring_customers']=[{'mobile':r.mobile,'name':r.name.upper(),'customer_type':r.customer_type,'created_at':r.created_at} for r in (db.execute(referred).all() if include_history else [])]
    result.update(customer_reward_details(db,mobile,include_history))
    if not include_history:return {**result,'sales':[],'orders':[],'returns_exchanges':[]}
    sales_rows=db.scalars(select(Sale).where(Sale.customer_mobile==mobile).order_by(Sale.id.desc()).limit(200)).all()
    sale_ids=[sale.id for sale in sales_rows]
    exchanges=db.scalars(select(ReturnExchange).where(ReturnExchange.sale_id.in_(sale_ids)).order_by(ReturnExchange.id.desc()).limit(200)).all() if sale_ids else []
    orders_rows=db.scalars(select(Order).where(Order.user_id==account.id).order_by(Order.id.desc()).limit(200)).all() if account else []
    return {**result,'sales':[sale_view(db,sale) for sale in sales_rows],'orders':[order_view(db,order,user) for order in orders_rows],'returns_exchanges':[return_exchange_view(db,exchange) for exchange in exchanges]}

@router.get(prefix+'/admin/customers/{mobile}/history/{kind}')
def customer_history(mobile:str,kind:str,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin',));customer,account=customer_identity(db,mobile)
    if paging.page is None:paging.page=1
    if kind=='sales':
        q=select(Sale).where(Sale.customer_mobile==mobile).order_by(Sale.id.desc())
        return paging.result([sale_view(db,r) for r in db.scalars(paging.query(db,q))])
    if kind=='online':
        q=select(Order).where(Order.user_id==(account.id if account else -1)).order_by(Order.id.desc())
        return paging.result([order_view(db,r,user) for r in db.scalars(paging.query(db,q))])
    if kind=='returns':
        q=select(ReturnExchange).where(ReturnExchange.sale_id.in_(select(Sale.id).where(Sale.customer_mobile==mobile))).order_by(ReturnExchange.id.desc())
        return paging.result([return_exchange_view(db,r) for r in db.scalars(paging.query(db,q))])
    if kind=='referrals':
        q=select(POSCustomer).where(POSCustomer.referred_by_mobile==mobile).order_by(POSCustomer.id.desc())
        items=[]
        for r in db.scalars(paging.query(db,q)):
            online=db.scalar(select(User.name).where(User.role=='customer',User.phone==r.mobile))
            items.append({'mobile':r.mobile,'name':(online or r.name).upper(),'customer_type':r.customer_type,'created_at':r.created_at})
        return paging.result(items)
    if kind=='rewards':
        q=select(ReferralRewardEntry).where(ReferralRewardEntry.mobile==mobile).order_by(ReferralRewardEntry.id.desc())
        from .rewards import REWARD_LABELS
        labels=REWARD_LABELS
        items=[]
        for r in db.scalars(paging.query(db,q)):
            sale=db.get(Sale,r.sale_id)
            items.append({'id':r.id,'kind':r.kind,'label':labels.get(r.kind,r.kind),'amount':str(r.amount),'receipt':f'POS-{r.sale_id:06d}','customer_name':sale.customer_name,'branch_name':db.get(Branch,sale.branch_id).name,'created_at':r.created_at})
        return paging.result(items)
    raise HTTPException(422,'Unknown customer history type.')
