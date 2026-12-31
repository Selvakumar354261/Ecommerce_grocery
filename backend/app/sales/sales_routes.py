"""Point of sale, receipts, returns and exchanges."""
from ..core.common import *

router=APIRouter()

@router.post(prefix+'/sales',status_code=201)
def sale_create(data:SaleIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    scope(user,data.branch_id,('admin','manager','cashier'))
    b=get_or_404(db,Branch,data.branch_id)
    if not b.active: raise HTTPException(409,'Branch is inactive.')
    return idempotent(db,user,'sale.create',idempotency_key,data.model_dump(mode='json'),lambda:create_sale(db,user,data))

@router.get(prefix+'/pos-customers/lookup')
def pos_customer_lookup(mobile:str=Query(pattern=r'^[6-9][0-9]{9}$'),user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager','cashier'))
    customer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==mobile))
    account=db.scalar(select(User).where(User.role=='customer',User.phone==mobile))
    return {'found':customer is not None or account is not None,'name':account.name if account else customer.name if customer else None,'customer_code':customer.public_code if customer else None,'address':customer.address if customer else None,'customer_type':customer.customer_type if customer else 'retailer','ration_card_number':customer.ration_card_number if customer else None,'referred_by_mobile':customer.referred_by_mobile if customer else None}

@router.get(prefix+'/pos-customers/referrer')
def pos_referrer_lookup(mobile:str=Query(pattern=r'^[6-9][0-9]{9}$'),user:User=UserDep,db:DBSession=DB):
    require(user,('admin','manager','cashier'))
    customer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==mobile))
    account=db.scalar(select(User).where(User.role=='customer',User.phone==mobile))
    name=account.name if account else customer.name if customer else None
    return {'found':name is not None,'name':name.strip().upper() if name else None}

@router.post(prefix+'/pos/customers/prepare')
def pos_prepare_customer(data:POSCustomerPrepareIn,user:User=UserDep,db:DBSession=DB):
    scope(user,data.branch_id,('manager','cashier'))
    branch=get_or_404(db,Branch,data.branch_id)
    if not branch.active:raise HTTPException(409,'This branch is inactive.')
    shift=db.scalar(select(Shift).where(Shift.actor_id==user.id,Shift.branch_id==data.branch_id,Shift.closed_at==None).with_for_update())
    if not shift:raise HTTPException(409,'Open your cashier shift before starting a bill.')
    lock_rewards(db)
    customer=resolve_pos_customer(db,data.customer_mobile,data.customer_name)
    if 'referred_by_mobile' in data.model_fields_set:
        if data.referred_by_mobile:
            referrer=db.scalar(select(POSCustomer.id).where(POSCustomer.mobile==data.referred_by_mobile))
            online_referrer=db.scalar(select(User.id).where(User.role=='customer',User.phone==data.referred_by_mobile))
            if referrer is None and online_referrer is None:raise HTTPException(422,'No customer was found with the referring mobile number. Check the number or add that customer first.')
        customer.referred_by_mobile=data.referred_by_mobile
        customer.updated_at=now()
    if 'ration_card_number' in data.model_fields_set:
        from ..customers.rewards import set_ration_card
        set_ration_card(db,customer,data.ration_card_number)
        customer.updated_at=now()
    if data.customer_type is not None:
        if customer.customer_type!=data.customer_type:audit(db,user,'pos.customer_type_changed',customer.id,before=customer.customer_type,after=data.customer_type,branch_id=data.branch_id)
        customer.customer_type=data.customer_type;customer.updated_at=now()
    if 'customer_address' in data.model_fields_set:
        customer.address=(data.customer_address or '').strip() or None
        customer.updated_at=now()
    audit(db,user,'pos.customer_confirmed',customer.id,branch_id=data.branch_id)
    from ..customers.rewards import referral_identity
    db.flush()
    return {'customer_id':customer.id,'mobile':customer.mobile,'name':customer.name,'customer_code':customer.public_code,'address':customer.address,'customer_type':customer.customer_type,'ration_card_number':customer.ration_card_number,'referred_by_mobile':customer.referred_by_mobile,'referral_eligibility':referral_identity(db,customer)}

@router.get(prefix+'/pos/prices')
def pos_customer_prices(branch_id:int=Query(gt=0),customer_id:int=Query(gt=0),user:User=UserDep,db:DBSession=DB):
    scope(user,branch_id,('manager','cashier'))
    customer=get_or_404(db,POSCustomer,customer_id)
    variants=db.scalars(select(Variant).join(Product).where(Variant.active==True,Product.active==True)).all()
    return {'customer_type':customer.customer_type,'prices':[{'variant_id':v.id,'price':str(v.wholesale_price if customer.customer_type=='wholesaler' else v.price) if (v.wholesale_price if customer.customer_type=='wholesaler' else v.price) is not None else None} for v in variants]}

@router.get(prefix+'/pos/scan')
def pos_scan(code:str=Query(min_length=2,max_length=60),branch_id:int=Query(gt=0),customer_id:int=Query(gt=0),user:User=UserDep,db:DBSession=DB):
    scope(user,branch_id,('manager','cashier'))
    shift=db.scalar(select(Shift.id).where(Shift.actor_id==user.id,Shift.branch_id==branch_id,Shift.closed_at==None))
    if shift is None:raise HTTPException(409,'Open your cashier shift before adding products to the bill.')
    customer=db.get(POSCustomer,customer_id)
    if not customer or len(customer.name.strip())<2:raise HTTPException(422,'Confirm customer details before adding products to the bill.')
    branch=get_or_404(db,Branch,branch_id)
    if not branch.active:raise HTTPException(409,'This branch is inactive.')
    clean=code.strip()
    variant=db.scalar(select(Variant).where(func.lower(Variant.sku)==clean.lower(),Variant.active==True))
    if not variant:raise HTTPException(404,'No active product matches this barcode or SKU.')
    product=db.get(Product,variant.product_id)
    if not product or not product.active:raise HTTPException(404,'No active product matches this barcode or SKU.')
    stock=db.scalar(select(Stock).where(Stock.branch_id==branch_id,Stock.variant_id==variant.id))
    if not stock:raise HTTPException(409,'This product is not configured for the working branch.')
    quantity=available(stock)
    if quantity<variant.min_qty:raise HTTPException(409,f'{product.name} is out of stock at this branch.')
    return {'variant_id':variant.id,'sku':variant.sku,'name':product.name,'label':variant.label,'unit':variant.unit,'price':str(pos_price(variant,customer.customer_type)),'min_qty':str(variant.min_qty),'step':str(variant.step),'max_qty':str(variant.max_qty),'available':str(quantity),'requires_quantity':needs_quantity_entry(variant)}

@router.get(prefix+'/sales')
def sales(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id,('admin','manager','cashier'))
    statement=select(Sale)
    if branch_id is not None: statement=statement.where(Sale.branch_id==branch_id)
    return paging.result([sale_view(db,s) for s in db.scalars(paging.query(db,statement.order_by(Sale.id.desc()),200)).all()])

@router.get(prefix+'/online-sales')
def online_sales(branch_id:int|None=None,user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id,('admin','manager','cashier'))
    statement=select(Order).where(Order.payment_status=='paid')
    if branch_id is not None: statement=statement.where(Order.branch_id==branch_id)
    return paging.result([order_view(db,order,user) for order in db.scalars(paging.query(db,statement.order_by(Order.id.desc()),200)).all()])

@router.get(prefix+'/sales/{ident}')
def sale_receipt(ident:int,user:User=UserDep,db:DBSession=DB):
    sale=get_or_404(db,Sale,ident);scope(user,sale.branch_id,('admin','manager','cashier'))
    return sale_view(db,sale)

@router.get(prefix+'/return-exchanges')
def return_exchanges(branch_id:int|None=None,kind:str|None=Query(default=None,pattern='^(exchange|refund)$'),user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id,('admin','manager','cashier'))
    statement=select(ReturnExchange)
    if branch_id is not None: statement=statement.where(ReturnExchange.branch_id==branch_id)
    if kind is not None: statement=statement.where(ReturnExchange.kind==kind)
    transactions=db.scalars(paging.query(db,statement.order_by(ReturnExchange.id.desc()),200)).all()
    return paging.result([return_exchange_view(db,transaction) for transaction in transactions])

@router.post(prefix+'/sales/{ident}/returns')
def sale_return(ident:int,data:ReturnIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    sale=get_or_404(db,Sale,ident,True);scope(user,sale.branch_id,('admin','manager'))
    def apply():
        lock_rewards(db)
        item=get_or_404(db,SaleItem,data.item_id,True)
        if item.sale_id!=ident or data.quantity>item.quantity-item.returned: raise HTTPException(409,'Return quantity exceeds the remaining sale quantity.')
        if data.quantity!=item.quantity-item.returned: raise HTTPException(422,'Return the remaining line quantity in one operation.')
        s=lock_stock(db,sale.branch_id,[item.variant_id])[item.variant_id]
        refund,reward_restored=return_values(item,data.quantity)
        item.returned+=data.quantity;sale.refunded+=refund;s.on_hand+=data.quantity
        if data.condition=='damaged': s.damaged+=data.quantity
        adjust_return(db,sale)
        db.add(Movement(branch_id=sale.branch_id,variant_id=item.variant_id,delta=data.quantity,kind='sale_return',reference=f'POS-{ident}',reason=data.reason,actor_id=user.id))
        audit(db,user,'sale.cash_refund',ident,amount=str(refund),condition=data.condition,reason=data.reason)
        return {'refund':str(refund),'reward_restored':str(reward_restored)}
    return idempotent(db,user,f'sale.return.{ident}',idempotency_key,data.model_dump(mode='json'),apply)

@router.get(prefix+'/return-sales')
def return_sales(branch_id:int|None=None,q:str=Query(min_length=3,max_length=30),user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    if branch_id is None: require(user,('admin',))
    else: scope(user,branch_id,('admin','manager'))
    normalized=q.strip().upper();statement=select(Sale)
    if branch_id is not None: statement=statement.where(Sale.branch_id==branch_id)
    if normalized.startswith('POS-') and normalized[4:].isdigit():statement=statement.where(Sale.id==int(normalized[4:]))
    elif q.strip().isdigit():statement=statement.where(Sale.customer_mobile==q.strip())
    else:return paging.result([])
    return paging.result([sale_view(db,s) for s in db.scalars(paging.query(db,statement.order_by(Sale.id.desc()),50)).all()])

def exchange_quote(db,sale,data):
    return_total=Decimal(0);reward_restored=Decimal(0)
    for requested in data.returns:
        item=get_or_404(db,SaleItem,requested.item_id)
        if item.sale_id!=sale.id:raise HTTPException(409,'A return line does not belong to this receipt.')
        if requested.quantity>item.quantity-item.returned:raise HTTPException(409,'Return quantity exceeds the remaining returnable quantity.')
        stock_quantity(db,item.variant_id,requested.quantity)
        cash_value,reward_value=return_values(item,requested.quantity);return_total+=cash_value;reward_restored+=reward_value
    replacements=lines(db,data.replacements,sale.customer_type) if data.replacements else []
    replacement_total=sum((x['line_total'] for x in replacements),Decimal(0))
    return_total=money(return_total);replacement_total=money(replacement_total)
    return {'return_total':format(return_total,'.2f'),'reward_restored':format(reward_restored,'.2f'),'replacement_total':format(replacement_total,'.2f'),'amount_due':format(money(max(replacement_total-return_total,Decimal(0))),'.2f'),'refund_due':format(money(max(return_total-replacement_total,Decimal(0))),'.2f')}

@router.post(prefix+'/sales/{ident}/return-exchange/quote')
def return_exchange_quote(ident:int,data:ReturnExchangeIn,user:User=UserDep,db:DBSession=DB):
    sale=get_or_404(db,Sale,ident);scope(user,sale.branch_id,('admin','manager'))
    return exchange_quote(db,sale,data)

@router.post(prefix+'/sales/{ident}/return-exchange')
def return_exchange(ident:int,data:ReturnExchangeIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    sale=get_or_404(db,Sale,ident,True);scope(user,sale.branch_id,('admin','manager'))
    def apply():
        shift=db.scalar(select(Shift).where(Shift.actor_id==user.id,Shift.branch_id==sale.branch_id,Shift.closed_at==None).with_for_update())
        if not shift:raise HTTPException(409,'Open your cashier shift before processing a return or exchange.')
        lock_rewards(db)
        originals=[]
        for requested in data.returns:
            item=get_or_404(db,SaleItem,requested.item_id,True)
            if item.sale_id!=sale.id:raise HTTPException(409,'A return line does not belong to this receipt.')
            if requested.quantity>item.quantity-item.returned:raise HTTPException(409,'Return quantity exceeds the remaining returnable quantity.')
            stock_quantity(db,item.variant_id,requested.quantity)
            originals.append((requested,item))
        replacements=lines(db,data.replacements,sale.customer_type) if data.replacements else []
        variant_ids={item.variant_id for _,item in originals}|{x['variant_id'] for x in replacements}
        stocks=lock_stock(db,sale.branch_id,variant_ids)
        returned_rows=[];return_total=Decimal(0)
        for requested,item in originals:
            value,reward_value=return_values(item,requested.quantity);return_total+=value;item.returned+=requested.quantity
            stock=stocks[item.variant_id];stock.on_hand+=requested.quantity
            if requested.condition=='damaged':stock.damaged+=requested.quantity
            returned_rows.append({'item_id':item.id,'variant_id':item.variant_id,'name':item.name,'unit':item.unit,'quantity':str(requested.quantity),'price':str(item.price),'line_total':str(value),'reward_restored':str(reward_value),'condition':requested.condition})
            db.add(Movement(branch_id=sale.branch_id,variant_id=item.variant_id,delta=requested.quantity,kind='exchange_return',reference=f'POS-{sale.id}',reason=data.reason,actor_id=user.id))
        replacement_rows=[];replacement_total=Decimal(0)
        for replacement in replacements:
            stock=stocks[replacement['variant_id']]
            if available(stock)<replacement['quantity']:raise HTTPException(409,f"Only {available(stock)} available for {replacement['name']}.")
            stock.on_hand-=replacement['quantity'];replacement_total+=replacement['line_total']
            replacement_rows.append({k:str(v) if isinstance(v,Decimal) else v for k,v in replacement.items()})
            db.add(Movement(branch_id=sale.branch_id,variant_id=replacement['variant_id'],delta=-replacement['quantity'],kind='exchange_issue',reference=f'POS-{sale.id}',reason=data.reason,actor_id=user.id))
        return_total=money(return_total);replacement_total=money(replacement_total)
        amount_due=money(max(replacement_total-return_total,Decimal(0)));refund_due=money(max(return_total-replacement_total,Decimal(0)))
        if data.settlement_method=='cash' and amount_due>0:
            if data.amount_tendered is None:raise HTTPException(422,'Enter the cash received from the customer.')
            if data.amount_tendered<amount_due:raise HTTPException(422,'Cash received cannot be less than the exchange balance.')
            amount_tendered=money(data.amount_tendered);change_due=money(amount_tendered-amount_due)
        else:
            if data.amount_tendered is not None:raise HTTPException(422,'Cash received is only used when the customer owes a cash balance.')
            amount_tendered=None;change_due=Decimal(0)
        sale.refunded+=return_total
        adjust_return(db,sale)
        transaction=ReturnExchange(sale_id=sale.id,branch_id=sale.branch_id,actor_id=user.id,shift_id=shift.id,customer_code=sale.customer_code,kind='exchange' if replacements else 'refund',returned_items=returned_rows,replacement_items=replacement_rows,return_total=return_total,replacement_total=replacement_total,amount_due=amount_due,refund_due=refund_due,settlement_method=data.settlement_method,amount_tendered=amount_tendered,change_due=change_due,reason=data.reason)
        db.add(transaction);db.flush();audit(db,user,'sale.return_exchange',transaction.id,sale_id=sale.id,amount_due=str(amount_due),refund_due=str(refund_due))
        return return_exchange_view(db,transaction)
    return idempotent(db,user,f'sale.return_exchange.{ident}',idempotency_key,data.model_dump(mode='json'),apply)
