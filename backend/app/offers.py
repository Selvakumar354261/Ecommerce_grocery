"""Customised offers for counter bills and online orders.

One offer applies per bill: the automatic one that saves the most, or an entered
code. The same engine prices the online checkout, the cashier's bill and the
example shown while an offer is being made, so they can never disagree.
"""
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_CEILING, ROUND_DOWN, ROUND_HALF_UP
import re
from types import SimpleNamespace
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import func, or_, select

from .db import database
from .models import Branch, Movement, Offer, OfferRedemption, Order, OrderItem, POSCustomer, Product, ReturnExchange, Sale, SaleItem, Stock, User, Variant, now
from .security import current_user, require
from .pagination import PageQuery

PAISA=Decimal('.01')
ZERO=Decimal(0)
# Loose goods are counted in their own unit; packs, bags and bottles are all "pieces".
MEASURED={'kg','litre','grm','liter','milliliter'}
Quantity=Annotated[Decimal,Field(gt=0,le=100000,max_digits=14,decimal_places=3)]
Amount=Annotated[Decimal,Field(gt=0,le=10000000,max_digits=12,decimal_places=2)]
Ident=Annotated[int,Field(gt=0)]


class ComboItem(BaseModel):
    model_config=ConfigDict(extra='forbid')
    product_id:Ident|None=None
    variant_id:Ident|None=None
    quantity:Quantity=Decimal(1)

    @model_validator(mode='after')
    def one_target(self):
        if (self.product_id is None)==(self.variant_id is None):raise ValueError('Choose one product for each combo line.')
        return self


class Tier(BaseModel):
    model_config=ConfigDict(extra='forbid')
    spend:Amount
    kind:Literal['fixed','percent']
    value:Amount

    @model_validator(mode='after')
    def sensible(self):
        if self.kind=='percent' and self.value>99:raise ValueError('Percentage discount must be between 0 and 99.')
        if self.kind=='fixed' and self.value>=self.spend:raise ValueError('The saving on each step must be less than the amount spent.')
        return self


class Rules(BaseModel):
    """Details that only some kinds of offer need."""
    model_config=ConfigDict(extra='forbid')
    per_item:bool=False                      # fixed: take the amount off every item
    buy_quantity:Quantity|None=None          # buy_get
    get_quantity:Quantity|None=None
    mix:bool=False                           # buy_get: different products count together
    get_product_ids:list[Ident]=Field(default_factory=list,max_length=100)
    get_variant_ids:list[Ident]=Field(default_factory=list,max_length=100)
    max_per_bill:int|None=Field(default=None,ge=1,le=100000)   # buy_get, combo
    combo:list[ComboItem]=Field(default_factory=list,max_length=10)
    tiers:list[Tier]=Field(default_factory=list,max_length=10)


KEEP={'percent':set(),'fixed':{'per_item'},'buy_get':{'buy_quantity','get_quantity','mix','get_product_ids','get_variant_ids','max_per_bill'},'combo':{'combo','max_per_bill'},'tiers':{'tiers'}}


class OfferIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=2,max_length=120)
    code:str|None=Field(default=None,max_length=40)
    discount_type:Literal['fixed','percent','buy_get','combo','tiers']
    value:Decimal|None=Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    rules:Rules=Field(default_factory=Rules)
    channel:Literal['both','counter','online']='both'
    customer_group:Literal['all','new','retailer','wholesaler','selected']='all'
    customer_mobiles:list[Annotated[str,StringConstraints(pattern=r'^[6-9][0-9]{9}$')]]=Field(default_factory=list,max_length=5000)
    min_spend:Decimal=Field(default=0,ge=0,le=10000000,max_digits=12,decimal_places=2)
    max_discount:Decimal|None=Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    branch_ids:list[int]=Field(default_factory=list,max_length=200)
    categories:list[Annotated[str,StringConstraints(min_length=1,max_length=200)]]=Field(default_factory=list,max_length=200)
    product_ids:list[int]=Field(default_factory=list,max_length=1000)
    variant_ids:list[int]=Field(default_factory=list,max_length=1000)
    starts_at:datetime|None=None
    ends_at:datetime|None=None
    total_limit:int|None=Field(default=None,ge=1,le=100000000)
    per_customer_limit:int|None=Field(default=None,ge=1,le=1000000)
    active:bool=True

    @model_validator(mode='after')
    def check(self):
        self.code=self.code.upper() if self.code else None
        if self.code and not re.fullmatch(r'[A-Z0-9_-]{3,40}',self.code):raise ValueError('Voucher codes need 3–40 letters, numbers, hyphens or underscores.')
        kind,rules=self.discount_type,self.rules
        if kind=='tiers':self.value=None
        elif self.value is None:raise ValueError('Enter the price of the combo.' if kind=='combo' else 'Enter the discount.')
        if kind=='percent' and self.value>99:raise ValueError('Percentage discount must be between 0 and 99.')
        if kind=='buy_get':
            if not rules.buy_quantity or not rules.get_quantity:raise ValueError('Enter how many to buy and how many are free.')
            if self.value>100:raise ValueError('The free items cannot be discounted by more than 100%.')
        if kind=='combo':
            targets=[(x.product_id,x.variant_id) for x in rules.combo]
            if len(targets)!=len(set(targets)):raise ValueError('Each product can be in a combo only once. Change its quantity instead.')
            if not rules.combo or (len(targets)==1 and rules.combo[0].quantity<=1):raise ValueError('A combo needs at least two items.')
        if kind=='tiers':
            spends=[x.spend for x in rules.tiers]
            if not spends:raise ValueError('Add at least one spending step.')
            if spends!=sorted(set(spends)):raise ValueError('Each step must need a higher spend than the one before.')
        # Drop whatever this kind of offer does not use, so a changed kind leaves nothing behind.
        self.rules=Rules(**{key:getattr(rules,key) for key in KEEP[kind]})
        if kind not in ('percent','fixed'):self.min_spend=ZERO
        if kind=='combo':self.categories,self.product_ids,self.variant_ids=[],[],[]
        if self.customer_group!='selected':self.customer_mobiles=[]
        elif not self.customer_mobiles:raise ValueError('Choose at least one customer for this offer.')
        self.customer_mobiles=list(dict.fromkeys(self.customer_mobiles))
        for values in (self.branch_ids,self.product_ids,self.variant_ids,self.rules.get_product_ids,self.rules.get_variant_ids):
            if any(v<=0 for v in values) or len(values)!=len(set(values)):raise ValueError('Select each valid branch/product only once.')
        if len(self.categories)!=len(set(self.categories)):raise ValueError('Select each product group only once.')
        for stamp in (self.starts_at,self.ends_at):
            if stamp and stamp.utcoffset() is None:raise ValueError('Offer times must include a timezone.')
        if self.starts_at and self.ends_at and self.ends_at<=self.starts_at:raise ValueError('End time must be after start time.')
        return self

    def columns(self):
        return {**self.model_dump(exclude={'rules'}),'rules':self.rules.model_dump(mode='json',include=KEEP[self.discount_type])}


def cash(value):return Decimal(value).quantize(PAISA,rounding=ROUND_HALF_UP)
def plain(value):return format(Decimal(value).normalize(),'f')
def rupees(value):
    text=f'{cash(value):,.2f}'
    return '₹'+text.removesuffix('.00')


# ---- What an offer is worth on a bill ----

def describe_lines(db,checked):
    """Add the product and group of every bill line."""
    known={v.id:(v.product_id,category) for v,category in db.execute(select(Variant,Product.category).join(Product,Product.id==Variant.product_id).where(Variant.id.in_([x['variant_id'] for x in checked])))}
    return [{**x,'product_id':known[x['variant_id']][0],'category':known[x['variant_id']][1]} for x in checked]

def targets(line,products,variants,categories=()):
    return line['product_id'] in products or line['variant_id'] in variants or line['category'] in categories

def in_scope(offer,line):
    if not (offer.categories or offer.product_ids or offer.variant_ids):return True
    return targets(line,offer.product_ids,offer.variant_ids,offer.categories)

def is_gift(offer,line):return targets(line,offer.rules.get('get_product_ids',()),offer.rules.get('get_variant_ids',()))
def has_gift(offer):return bool(offer.rules.get('get_product_ids') or offer.rules.get('get_variant_ids'))
def fits(slot,line):return line['variant_id']==slot['variant_id'] if slot.get('variant_id') else line['product_id']==slot['product_id']
def total(lines):return sum((x['line_total'] for x in lines),ZERO)
def pieces(lines):return sum((x['quantity'] for x in lines),ZERO)

def value_of(lines,quantity,dearest=False):
    """Price of some of these items, starting from the cheapest (or dearest)."""
    worth=ZERO
    for line in sorted(lines,key=lambda x:x['line_total']/x['quantity'],reverse=dearest):
        take=min(quantity,line['quantity']);worth+=line['line_total']*take/line['quantity'];quantity-=take
        if quantity<=0:break
    return worth

def buckets(offer,lines):
    """Items that count together for "buy X get Y" of the same product."""
    result={}
    for line in lines:
        key=(line['unit'] if line['unit'] in MEASURED else 'pieces') if offer.rules.get('mix') else line['variant_id']
        result.setdefault(key,[]).append(line)
    return list(result.values())

def tier_saving(tier,spend):
    return spend*Decimal(tier['value'])/100 if tier['kind']=='percent' else Decimal(tier['value'])

def benefit(offer,lines):
    """(saving, the lines that share it). Nothing here looks at dates, customers or limits."""
    rules=offer.rules or {};kind=offer.discount_type;saving=ZERO
    limit=rules.get('max_per_bill') or 10**9
    scoped=[x for x in lines if in_scope(offer,x)]
    if kind in ('percent','fixed'):
        if scoped and total(scoped)>=offer.min_spend:
            if kind=='percent':saving=total(scoped)*offer.value/100
            elif rules.get('per_item'):saving=sum((min(offer.value*x['quantity'],x['line_total']) for x in scoped),ZERO)
            else:saving=offer.value
    elif kind=='tiers':
        reached=[x for x in rules['tiers'] if total(scoped)>=Decimal(x['spend'])]
        if reached:saving=tier_saving(reached[-1],total(scoped))
    elif kind=='buy_get':
        buy,get=Decimal(rules['buy_quantity']),Decimal(rules['get_quantity']);free=ZERO
        if has_gift(offer):
            gifts=[x for x in lines if is_gift(offer,x)];bought=[x for x in scoped if not is_gift(offer,x)]
            free=value_of(gifts,min(min(pieces(bought)//buy,limit)*get,pieces(gifts)))
            scoped=bought+gifts
        else:
            for bucket in sorted(buckets(offer,scoped),key=lambda b:-total(b)/pieces(b)):
                times=min(pieces(bucket)//(buy+get),limit);limit-=times
                free+=value_of(bucket,times*get)
        saving=free*offer.value/100
    elif kind=='combo':
        parts=[([x for x in lines if fits(slot,x)],Decimal(slot['quantity'])) for slot in rules['combo']]
        most=int(min([limit,*(pieces(found)//need for found,need in parts)]))
        # With different sizes on one bill a further set can cost more than it saves, so keep the best count.
        for sets in range(1,min(most,500)+1):
            saving=max(saving,sum((value_of(found,need*sets,True) for found,need in parts),ZERO)-offer.value*sets)
        if most>500:saving=max(saving,sum((value_of(found,need*most,True) for found,need in parts),ZERO)-offer.value*most)
        scoped=[x for x in lines if any(fits(slot,x) for slot in rules['combo'])]
    if offer.max_discount is not None:saving=min(saving,offer.max_discount)
    # Free-order/payment workflows are separate. A promotion cannot make the
    # payable merchandise amount less than one paisa or discount delivery.
    return max(ZERO,cash(min(saving,total(scoped),max(ZERO,total(lines)-PAISA)))),scoped

def share(lines,scoped,discount):
    """Split a saving over the lines of the offer, exactly, so a refund returns what was really paid."""
    ids={x['variant_id'] for x in scoped};whole=total(scoped)
    parts=[(discount*x['line_total']/whole if x['variant_id'] in ids and whole else ZERO) for x in lines]
    result=[x.quantize(PAISA,rounding=ROUND_DOWN) for x in parts]
    left=int((discount-sum(result,ZERO))/PAISA)
    for index in sorted(range(len(parts)),key=lambda i:(result[i]-parts[i],i)):
        if left<=0:break
        if parts[index]>0 and result[index]<lines[index]['line_total']:result[index]+=PAISA;left-=1
    return result

def apply_share(checked,shares):
    for line,amount in zip(checked,shares):
        line['offer_discount']=amount;line['line_total']-=amount


# ---- Who and when ----

def customer_of(db,user=None,customer=None):
    """The same person online and at the counter is recognised by mobile number."""
    if customer is not None:
        account=db.scalar(select(User).where(User.role=='customer',User.phone==customer.mobile))
        return SimpleNamespace(mobile=customer.mobile,user_id=account.id if account else None,type=customer.customer_type)
    if user is None:return None
    known=db.scalar(select(POSCustomer).where(POSCustomer.mobile==user.phone)) if user.phone else None
    return SimpleNamespace(mobile=user.phone,user_id=user.id,type=known.customer_type if known else 'retailer')

def used(db,offer_id,who=None):
    q=select(func.count()).select_from(OfferRedemption).where(OfferRedemption.offer_id==offer_id)
    if who is not None:
        q=q.where(or_(*([OfferRedemption.user_id==who.user_id] if who.user_id else []),*([OfferRedemption.mobile==who.mobile] if who.mobile else [])))
    return db.scalar(q)

def is_new(db,who):
    if who.mobile and db.scalar(select(Sale.id).where(Sale.customer_mobile==who.mobile).limit(1)):return False
    return not (who.user_id and db.scalar(select(Order.id).where(Order.user_id==who.user_id,Order.status!='cancelled').limit(1)))

def refusal(db,offer,branch_id,channel,who):
    """Why this offer cannot be used here and now by this customer, or ''."""
    if not offer.active:return 'This offer is paused.'
    if offer.starts_at and offer.starts_at>now():return 'This offer has not started yet.'
    if offer.ends_at and offer.ends_at<=now():return 'This offer has expired.'
    if offer.channel not in ('both',channel):return 'This offer is only for the online shop.' if channel=='counter' else 'This offer can be used only in our shops.'
    if offer.branch_ids and branch_id not in offer.branch_ids:return 'This offer is not available at this branch.'
    if offer.total_limit and used(db,offer.id)>=offer.total_limit:return 'This offer has reached its usage limit.'
    if offer.customer_group!='all' or offer.per_customer_limit:
        if who is None:return 'Sign in to check your eligibility for this offer.'
        if offer.customer_group=='selected' and who.mobile not in offer.customer_mobiles:return 'This offer is for selected customers only.'
        if offer.customer_group in ('retailer','wholesaler') and who.type!=offer.customer_group:return f'This offer is for {"wholesale" if offer.customer_group=="wholesaler" else "retail"} customers only.'
        if offer.customer_group=='new' and not is_new(db,who):return 'This offer is only for a first purchase.'
        if offer.per_customer_limit and used(db,offer.id,who)>=offer.per_customer_limit:return 'You have already used this offer the maximum number of times.' if channel=='online' else 'This customer has already used this offer the maximum number of times.'
    return ''

def not_enough(offer):
    if offer.discount_type in ('buy_get','combo'):return 'Add all the items this offer needs first.'
    return 'The eligible products do not meet this offer’s minimum spend.'


# ---- "Add one more and it is free" ----

def priced_line(variant,product,quantity,customer_type):
    from .services import pos_price
    price=pos_price(variant,customer_type,quantity)
    return {'variant_id':variant.id,'product_id':product.id,'category':product.category,'name':product.name,'unit':variant.unit,'quantity':quantity,'price':price,'line_total':cash(price*quantity)}

def candidates(db,products,variants,branch_id=None):
    """Sellable options, cheapest first."""
    q=select(Variant,Product).join(Product,Product.id==Variant.product_id).where(or_(Variant.product_id.in_(products),Variant.id.in_(variants)),Variant.active==True,Product.active==True)
    if branch_id:q=q.join(Stock,(Stock.variant_id==Variant.id)&(Stock.branch_id==branch_id)).where(Stock.on_hand-Stock.reserved-Stock.damaged>=Variant.min_qty)
    return db.execute(q.order_by(Variant.price,Variant.id)).all()

def option_name(variant,product):
    return product.name if variant.label.lower()==variant.unit.lower() else f'{product.name} · {variant.label}'

def with_more(db,lines,variant,product,extra,customer_type):
    old=next((x for x in lines if x['variant_id']==variant.id),None)
    return [x for x in lines if x is not old]+[priced_line(variant,product,extra+(old['quantity'] if old else 0),customer_type)]

def hint(db,offer,lines,branch_id,customer_type):
    """The nearest next step on this offer: {'text','saving','variant_id','quantity'} or None."""
    rules=offer.rules or {};kind=offer.discount_type;scoped=[x for x in lines if in_scope(offer,x)];spent=total(scoped)
    if kind in ('percent','fixed','tiers'):
        if kind=='tiers':
            step=next((x for x in rules['tiers'] if spent<Decimal(x['spend'])),None)
            if not step:return None
            goal=Decimal(step['spend']);saving=tier_saving(step,goal)
        else:
            goal=offer.min_spend;saving=goal*offer.value/100 if kind=='percent' else offer.value
            if rules.get('per_item'):return None
        if not spent or spent>=goal or spent*2<goal:return None
        if offer.max_discount is not None:saving=min(saving,offer.max_discount)
        limited=offer.categories or offer.product_ids or offer.variant_ids
        return {'text':f'Spend {rupees(goal-spent)} more{" on the offer items" if limited else ""} to save {rupees(saving)}.','saving':cash(saving),'variant_id':None,'quantity':None}
    text='';wanted=None
    if kind=='buy_get':
        buy,get=Decimal(rules['buy_quantity']),Decimal(rules['get_quantity'])
        reward='free' if offer.value==100 else f'{plain(offer.value)}% off'
        if has_gift(offer):
            gifts=[x for x in lines if is_gift(offer,x)];bought=pieces([x for x in scoped if not is_gift(offer,x)])
            times=min(bought//buy,rules.get('max_per_bill') or 10**9);missing=times*get-pieces(gifts)
            if not times or missing<=0:return None
            found=candidates(db,rules['get_product_ids'],rules['get_variant_ids'],branch_id)
            if not found:return None
            held=next((x for x in found if any(x[0].id==g['variant_id'] for g in gifts)),found[0])
            wanted=(*held,missing);text=f'Add {plain(missing)} × {option_name(*held)}: it is {reward}.'
        else:
            near=[]
            for bucket in buckets(offer,scoped):
                rest=pieces(bucket)%(buy+get)
                if rest>0 and rest*2>=buy:near.append((buy+get-rest,rest>=buy,min(bucket,key=lambda x:x['line_total']/x['quantity'])))
            for missing,earned,line in sorted(near,key=lambda x:x[0]):
                found=candidates(db,(),(line['variant_id'],),branch_id)
                if not found:continue
                wanted=(*found[0],missing);name=option_name(*found[0])
                text=f'Add {plain(missing)} more {name}: it is {reward}.' if earned and missing<=get else f'Add {plain(missing)} more {name} and get {plain(get)} {reward}.'
                break
    elif kind=='combo':
        slots=[(slot,pieces([x for x in lines if fits(slot,x)])) for slot in rules['combo']]
        done=min(have//Decimal(slot['quantity']) for slot,have in slots)
        missing=[(slot,Decimal(slot['quantity'])*(done+1)-have) for slot,have in slots if have<Decimal(slot['quantity'])*(done+1)]
        # One item short is worth saying; a longer list is only noise at the counter.
        if len(missing)!=1 or (len(slots)==1 and missing[0][1]*2>Decimal(slots[0][0]['quantity'])):return None
        slot,extra=missing[0]
        found=candidates(db,(slot['product_id'],) if slot.get('product_id') else (),(slot['variant_id'],) if slot.get('variant_id') else (),branch_id)
        if not found:return None
        wanted=(*found[0],extra);text=f'Add {plain(extra)} × {option_name(*found[0])} to complete the combo for {rupees(offer.value)}.'
    if not wanted:return None
    try:saving,_=benefit(offer,with_more(db,lines,*wanted,customer_type))
    except HTTPException:return None  # No wholesale price for the extra item.
    return {'text':text,'saving':saving,'variant_id':wanted[0].id,'quantity':plain(wanted[2])}


def choose_offer(db,checked,branch_id,user=None,code='',lock=False,strict=False,channel='online',customer=None,hints=False):
    code=code.strip().upper()
    # A paused automatic offer never matters; a code still needs its reason.
    q=select(Offer).where(Offer.code==code if code else (Offer.code==None)&(Offer.active==True)).order_by(Offer.id)
    if lock:q=q.with_for_update().execution_options(populate_existing=True)
    found=db.scalars(q).all();lines=describe_lines(db,checked) if found else []
    who=customer_of(db,user,customer) if found else None
    best=None;best_amount=ZERO;best_lines=[];message='This voucher code was not found.' if code else '';open_offers=[]
    for offer in found:
        reason=refusal(db,offer,branch_id,channel,who)
        if reason:
            if code:message=reason
            continue
        open_offers.append(offer)
        saving,scoped=benefit(offer,lines)
        if code and saving<=0:message=not_enough(offer)
        if saving>best_amount:best,best_amount,best_lines=offer,saving,scoped
    if code and best is None and strict:raise HTTPException(422,message or 'This voucher cannot be applied to this order.')
    near=[]
    if hints:
        customer_type=customer.customer_type if customer is not None else 'retailer'
        for offer in open_offers:
            step=hint(db,offer,lines,branch_id,customer_type)
            if step and step['saving']>best_amount:near.append({**step,'offer_name':offer.name})
        near=[{**x,'saving':str(x['saving'])} for x in sorted(near,key=lambda x:-x['saving'])[:2]]
    return {'offer':best,'discount':best_amount,'message':message if code and best is None else '','hints':near,'shares':share(lines,best_lines,best_amount) if best else [ZERO]*len(checked)}


def record_use(db,offer,discount,order=None,sale=None,user=None):
    db.add(OfferRedemption(offer_id=offer.id,discount=discount,order_id=order.id if order else None,sale_id=sale.id if sale else None,
        user_id=user.id if user else None,mobile=sale.customer_mobile if sale else user.phone))


# ---- Offers shown to shoppers ----

public=APIRouter(prefix='/api/v1',tags=['Offers & vouchers'])

@public.get('/offers')
def running(db=Depends(database)):
    """Automatic online offers anyone may see. Codes and offers for chosen customers stay private."""
    rows=db.scalars(select(Offer).where(Offer.code==None,Offer.active==True,Offer.channel!='counter',Offer.customer_group.in_(('all','new')),
        or_(Offer.starts_at==None,Offer.starts_at<=now()),or_(Offer.ends_at==None,Offer.ends_at>now())).order_by(Offer.id.desc()).limit(50)).all()
    fields=('id','name','discount_type','value','rules','min_spend','max_discount','categories','product_ids','variant_ids','branch_ids','customer_group','ends_at')
    return [{key:str(getattr(x,key)) if isinstance(getattr(x,key),Decimal) else getattr(x,key) for key in fields} for x in rows if not x.total_limit or used(db,x.id)<x.total_limit]


# ---- Making and changing offers ----

router=APIRouter(prefix='/api/v1/admin/offers',tags=['Offers & vouchers'])


def admin(user=Depends(current_user)):
    require(user,('admin',));return user


def display(db,offer,book=None):
    from .offer_profit import report
    data={c.name:str(getattr(offer,c.name)) if isinstance(getattr(offer,c.name),Decimal) else getattr(offer,c.name) for c in Offer.__table__.columns}
    count,saved=db.execute(select(func.count(),func.coalesce(func.sum(OfferRedemption.discount),0)).where(OfferRedemption.offer_id==offer.id)).one()
    state='paused' if not offer.active else 'scheduled' if offer.starts_at and offer.starts_at>now() else 'expired' if offer.ends_at and offer.ends_at<=now() else 'exhausted' if offer.total_limit and count>=offer.total_limit else 'active'
    # Costs and prices change after an offer is saved, so a running one is checked again each time.
    losing=report(db,offer,book)['loss'] if state in ('active','scheduled') else 0
    return {**data,'uses':count,'saved':str(cash(saved)),'state':state,'losing':losing}


@router.get('')
def listing(user=Depends(admin),db=Depends(database),paging:PageQuery=Depends(PageQuery)):
    from .offer_profit import goods
    book=goods(db)
    return paging.result([display(db,o,book) for o in db.scalars(paging.query(db,select(Offer).order_by(Offer.id.desc())))])


def check_targets(db,data):
    rules=data.rules
    products={*data.product_ids,*rules.get_product_ids,*(x.product_id for x in rules.combo if x.product_id)}
    variants={*data.variant_ids,*rules.get_variant_ids,*(x.variant_id for x in rules.combo if x.variant_id)}
    for model,ids in ((Branch,set(data.branch_ids)),(Product,products),(Variant,variants)):
        if ids and len(db.scalars(select(model.id).where(model.id.in_(ids))).all())!=len(ids):raise HTTPException(422,'A selected branch/product no longer exists.')
    if data.categories:
        known=set(db.scalars(select(Product.category).where(Product.category.in_(data.categories))).all())
        if known!=set(data.categories):raise HTTPException(422,'A selected product group no longer has any products.')
    if rules.combo:
        owners=dict(db.execute(select(Variant.id,Variant.product_id).where(Variant.id.in_(variants))).all()) if variants else {}
        whole={x.product_id for x in rules.combo if x.product_id}
        if whole&{owners[x.variant_id] for x in rules.combo if x.variant_id}:raise HTTPException(422,'A combo cannot have a product and one of its own sizes on separate lines.')


def save(data,db,user,ident=None):
    from .offer_profit import refusal as loses,report
    from .services import audit,get_or_404
    offer=get_or_404(db,Offer,ident,True) if ident else None
    check_targets(db,data)
    if data.code and db.scalar(select(Offer.id).where(Offer.code==data.code,Offer.id!=(ident or -1))):raise HTTPException(422,'This voucher code is already used. Choose another code.')
    if offer and data.total_limit and data.total_limit<used(db,offer.id):raise HTTPException(422,'The total limit cannot be lower than the number already used.')
    # A paused offer costs nothing, so it can always be saved, and a losing one can always be paused.
    problem=loses(report(db,SimpleNamespace(**data.columns()))) if data.active else ''
    if problem:raise HTTPException(422,problem)
    if offer:
        for field,value in data.columns().items():setattr(offer,field,value)
    else:offer=Offer(**data.columns());db.add(offer)
    db.flush();audit(db,user,'offer.update' if ident else 'offer.create',offer.id,name=offer.name,kind=offer.discount_type,active=offer.active)
    return display(db,offer)


@router.post('',status_code=201)
def create(data:OfferIn,user=Depends(admin),db=Depends(database)):return save(data,db,user)


@router.put('/{ident}')
def update(ident:int,data:OfferIn,user=Depends(admin),db=Depends(database)):return save(data,db,user,ident)


@router.get('/margins')
def margins(user=Depends(admin),db=Depends(database)):
    """Cost and selling prices of everything on sale, shown beside the products while choosing them."""
    q=select(Variant).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True).order_by(Variant.id)
    return [{'variant_id':v.id,**{key:None if getattr(v,key) is None else str(getattr(v,key)) for key in ('price','wholesale_price','cost_price')}} for v in db.scalars(q)]


@router.post('/profit')
def profit(data:OfferIn,user=Depends(admin),db=Depends(database)):
    """What this offer would leave of the profit on each product. Saves nothing."""
    from .offer_profit import report
    check_targets(db,data);return report(db,SimpleNamespace(**data.columns()))


@router.get('/slow-products')
def slow_products(days:int=Query(30,ge=7,le=365),branch_id:list[int]=Query(default=[],max_length=200),limit:int=Query(12,ge=1,le=50),user=Depends(admin),db=Depends(database)):
    """Goods in stock that sell the least, so an offer can move them. Counter and online sales count, returns do not."""
    start=now()-timedelta(days=days)
    def here(q,column):return q.where(column.in_(branch_id)) if branch_id else q
    left=dict(db.execute(here(select(Stock.variant_id,func.sum(Stock.on_hand-Stock.reserved-Stock.damaged)),Stock.branch_id).group_by(Stock.variant_id)).all())
    sold={}
    def add(rows):
        for variant,quantity in rows:sold[variant]=sold.get(variant,ZERO)+quantity
    add(db.execute(here(select(SaleItem.variant_id,func.sum(SaleItem.quantity-SaleItem.returned)).join(Sale,Sale.id==SaleItem.sale_id).where(Sale.created_at>=start),Sale.branch_id).group_by(SaleItem.variant_id)).all())
    add(db.execute(here(select(OrderItem.variant_id,func.sum(OrderItem.quantity)).join(Order,Order.id==OrderItem.order_id).where(Order.created_at>=start,Order.status!='cancelled'),Order.branch_id).group_by(OrderItem.variant_id)).all())
    for goods in db.scalars(here(select(ReturnExchange.replacement_items).where(ReturnExchange.created_at>=start),ReturnExchange.branch_id)):
        add((x['variant_id'],Decimal(x['quantity'])) for x in goods)
    arrived=dict(db.execute(here(select(Movement.variant_id,func.min(Movement.created_at)).where(Movement.delta>0),Movement.branch_id).group_by(Movement.variant_id)).all())
    found=[]
    for variant,product in db.execute(select(Variant,Product).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True,Variant.price>0)):
        stock=left.get(variant.id) or ZERO;gone=sold.get(variant.id,ZERO)
        # More than half of the goods sold in the period is not slow, however little is left.
        if stock<variant.min_qty or stock<=0 or gone>stock:continue
        found.append((gone/(gone+stock),-stock*variant.price,variant,product,stock,gone))
    found.sort(key=lambda x:(x[0],x[1],x[2].id))
    # Something that came in during the period has had less time to sell, so its date is shown.
    return [{'product_id':p.id,'variant_id':v.id,'name':option_name(v,p),'unit':v.unit,'stock':plain(stock),'sold':plain(gone),'value':str(cash(stock*v.price)),
        'since':arrived[v.id] if arrived.get(v.id) and arrived[v.id]>start else None} for _,_,v,p,stock,gone in found[:limit]]


@router.get('/{ident}/customers')
def chosen_customers(ident:int,user=Depends(admin),db=Depends(database)):
    from .services import get_or_404
    offer=get_or_404(db,Offer,ident)
    names=dict(db.execute(select(POSCustomer.mobile,POSCustomer.name).where(POSCustomer.mobile.in_(offer.customer_mobiles))).all())
    names={**names,**dict(db.execute(select(User.phone,User.name).where(User.role=='customer',User.phone.in_(offer.customer_mobiles))).all())}
    return [{'mobile':x,'name':names.get(x,'')} for x in offer.customer_mobiles]


@router.post('/example')
def example(data:OfferIn,user=Depends(admin),db=Depends(database)):
    """A sample bill at today's prices, priced by the same code as a real one. Saves nothing."""
    check_targets(db,data)
    offer=SimpleNamespace(**data.columns());rules=offer.rules;kind=offer.discount_type
    customer_type='wholesaler' if data.customer_group=='wholesaler' else 'retailer'
    base=select(Variant,Product).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True,Variant.wholesale_price!=None if customer_type=='wholesaler' else Variant.price>0)
    def pick(products,variants,categories=(),skip=()):
        q=base
        if products or variants or categories:q=q.where(or_(Variant.product_id.in_(products),Variant.id.in_(variants),Product.category.in_(categories)))
        if skip:q=q.where(Variant.id.not_in(skip))
        # Something in stock makes the most believable example.
        stocked=select(Stock.id).where(Stock.variant_id==Variant.id,Stock.on_hand-Stock.reserved-Stock.damaged>0).exists()
        return db.execute(q.order_by(stocked.desc(),Variant.id).limit(1)).first()
    def allowed(variant,quantity):
        steps=max(ZERO,((quantity-variant.min_qty)/variant.step).to_integral_value(ROUND_CEILING));return min(variant.max_qty,variant.min_qty+steps*variant.step)
    lines=[]
    def put(found,quantity):
        if not found:raise HTTPException(422,'None of the chosen products has a price yet, so no example can be shown.')
        lines.append(priced_line(*found,allowed(found[0],quantity),customer_type));lines[-1].update(name=option_name(*found),cost=found[0].cost_price)
    if kind=='combo':
        for slot in rules['combo']:put(pick([slot['product_id']] if slot['product_id'] else [],[slot['variant_id']] if slot['variant_id'] else []),Decimal(slot['quantity']))
    elif kind=='buy_get':
        buy,get=Decimal(rules['buy_quantity']),Decimal(rules['get_quantity'])
        if has_gift(offer):
            gift=pick(rules['get_product_ids'],rules['get_variant_ids'])
            gifts=[v.id for v,_ in candidates(db,rules['get_product_ids'],rules['get_variant_ids'])]
            put(pick(offer.product_ids,offer.variant_ids,offer.categories,gifts),buy);put(gift,get)
        else:put(pick(offer.product_ids,offer.variant_ids,offer.categories),buy+get)
    else:
        found=pick(offer.product_ids,offer.variant_ids,offer.categories)
        goal=Decimal(rules['tiers'][-1]['spend']) if kind=='tiers' else offer.min_spend
        price=(found[0].wholesale_price if customer_type=='wholesaler' else found[0].price) if found else Decimal(1)
        put(found,max(Decimal(1),(goal/price).to_integral_value(ROUND_CEILING)))
    saving,_=benefit(offer,lines);whole=total(lines)
    note='';earned=None
    if all(x['cost'] is not None for x in lines):
        left=whole-saving-sum((x['cost']*x['quantity'] for x in lines),ZERO);earned={'amount':str(cash(left)),'percent':str((left/(whole-saving)*100).quantize(Decimal('.1')))}
    if not saving:note=f'These items normally cost {rupees(whole)}, so a combo price of {rupees(offer.value)} saves nothing. Use a lower price.' if kind=='combo' else 'One product alone does not reach this offer, so no example can be shown.'
    return {'lines':[{'name':x['name'],'unit':x['unit'],'quantity':plain(x['quantity']),'line_total':str(x['line_total'])} for x in lines],'subtotal':str(whole),'saving':str(saving),'total':str(whole-saving),'profit':earned,'note':note}
