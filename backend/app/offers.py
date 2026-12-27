"""Single-offer online discounts, validated and redeemed transactionally."""
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select

from .db import database
from .models import Branch, Offer, OfferRedemption, Product, Variant, now
from .security import current_user, require
from .pagination import PageQuery


class OfferIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=2,max_length=120)
    code:str|None=Field(default=None,max_length=40)
    discount_type:str=Field(pattern='^(fixed|percent)$')
    value:Decimal=Field(gt=0,le=1000000,max_digits=12,decimal_places=2)
    min_spend:Decimal=Field(default=0,ge=0,le=10000000,max_digits=12,decimal_places=2)
    max_discount:Decimal|None=Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    branch_ids:list[int]=Field(default_factory=list,max_length=200)
    product_ids:list[int]=Field(default_factory=list,max_length=1000)
    starts_at:datetime|None=None
    ends_at:datetime|None=None
    total_limit:int|None=Field(default=None,ge=1,le=100000000)
    per_customer_limit:int|None=Field(default=None,ge=1,le=1000000)
    active:bool=True

    @model_validator(mode='after')
    def rules(self):
        self.code=self.code.upper() if self.code else None
        if self.code and not re.fullmatch(r'[A-Z0-9_-]{3,40}',self.code):raise ValueError('Voucher codes need 3–40 letters, numbers, hyphens or underscores.')
        if self.discount_type=='percent' and self.value>99:raise ValueError('Percentage discount must be between 0 and 99.')
        for values in (self.branch_ids,self.product_ids):
            if any(v<=0 for v in values) or len(values)!=len(set(values)):raise ValueError('Select each valid branch/product only once.')
        for stamp in (self.starts_at,self.ends_at):
            if stamp and stamp.utcoffset() is None:raise ValueError('Offer times must include a timezone.')
        if self.starts_at and self.ends_at and self.ends_at<=self.starts_at:raise ValueError('End time must be after start time.')
        return self


def cash(value):return Decimal(value).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)


def used(db,offer_id,user_id=None):
    q=select(func.count()).select_from(OfferRedemption).where(OfferRedemption.offer_id==offer_id)
    if user_id is not None:q=q.where(OfferRedemption.user_id==user_id)
    return db.scalar(q)


def choose_offer(db,checked,branch_id,user=None,code='',lock=False,strict=False):
    code=code.strip().upper()
    q=select(Offer).where(Offer.code==code if code else Offer.code==None).order_by(Offer.id)
    if lock:q=q.with_for_update().execution_options(populate_existing=True)
    candidates=db.scalars(q).all()
    products={v.id:v.product_id for v in db.scalars(select(Variant).where(Variant.id.in_([line['variant_id'] for line in checked])))}
    subtotal=sum((line['line_total'] for line in checked),Decimal(0))
    best=None;best_amount=Decimal(0);message='This voucher code was not found.' if code else ''
    for offer in candidates:
        reason=''
        if not offer.active:reason='This offer is paused.'
        elif offer.starts_at and offer.starts_at>now():reason='This offer has not started yet.'
        elif offer.ends_at and offer.ends_at<=now():reason='This offer has expired.'
        elif offer.branch_ids and branch_id not in offer.branch_ids:reason='This offer is not available at this branch.'
        eligible=sum((line['line_total'] for line in checked if not offer.product_ids or products[line['variant_id']] in offer.product_ids),Decimal(0))
        if not reason and (eligible<=0 or eligible<offer.min_spend):reason='The eligible products do not meet this offer’s minimum spend.'
        if not reason and offer.total_limit and used(db,offer.id)>=offer.total_limit:reason='This offer has reached its usage limit.'
        if not reason and offer.per_customer_limit:
            if user is None:reason='Sign in to check your eligibility for this offer.'
            elif used(db,offer.id,user.id)>=offer.per_customer_limit:reason='You have already used this offer the maximum number of times.'
        if reason:
            if code:message=reason
            continue
        discount=cash(eligible*offer.value/100) if offer.discount_type=='percent' else offer.value
        if offer.max_discount is not None:discount=min(discount,offer.max_discount)
        # Free-order/payment workflows are separate. A promotion cannot make the
        # payable merchandise amount less than one paisa or discount delivery.
        discount=max(Decimal(0),cash(min(discount,eligible,max(Decimal(0),subtotal-Decimal('.01')))))
        if code and discount<=0:message='This voucher does not produce a discount for this basket.'
        if discount>best_amount:best,best_amount=offer,discount
    if code and best is None and strict:raise HTTPException(422,message or 'This voucher cannot be applied to this order.')
    return {'offer':best,'discount':best_amount,'message':message if code and best is None else ''}


router=APIRouter(prefix='/api/v1/admin/offers',tags=['Offers & vouchers'])


def admin(user=Depends(current_user)):
    require(user,('admin',));return user


def display(db,offer):
    data={c.name:str(getattr(offer,c.name)) if isinstance(getattr(offer,c.name),Decimal) else getattr(offer,c.name) for c in Offer.__table__.columns}
    count=used(db,offer.id)
    state='paused' if not offer.active else 'scheduled' if offer.starts_at and offer.starts_at>now() else 'expired' if offer.ends_at and offer.ends_at<=now() else 'exhausted' if offer.total_limit and count>=offer.total_limit else 'active'
    return {**data,'uses':count,'state':state}


@router.get('')
def listing(user=Depends(admin),db=Depends(database),paging:PageQuery=Depends(PageQuery)):
    return paging.result([display(db,o) for o in db.scalars(paging.query(db,select(Offer).order_by(Offer.id.desc())))])


def save(data,db,user,ident=None):
    from .services import audit,get_or_404
    offer=get_or_404(db,Offer,ident,True) if ident else None
    for model,ids in ((Branch,data.branch_ids),(Product,data.product_ids)):
        if ids and len(db.scalars(select(model.id).where(model.id.in_(ids))).all())!=len(ids):raise HTTPException(422,'A selected branch/product no longer exists.')
    if data.code and db.scalar(select(Offer.id).where(Offer.code==data.code,Offer.id!=(ident or -1))):raise HTTPException(422,'This voucher code is already used. Choose another code.')
    if offer and data.total_limit and data.total_limit<used(db,offer.id):raise HTTPException(422,'The total limit cannot be lower than the number already used.')
    if offer:
        for field,value in data.model_dump().items():setattr(offer,field,value)
    else:offer=Offer(**data.model_dump());db.add(offer)
    db.flush();audit(db,user,'offer.update' if ident else 'offer.create',offer.id)
    return display(db,offer)


@router.post('',status_code=201)
def create(data:OfferIn,user=Depends(admin),db=Depends(database)):return save(data,db,user)


@router.put('/{ident}')
def update(ident:int,data:OfferIn,user=Depends(admin),db=Depends(database)):return save(data,db,user,ident)
