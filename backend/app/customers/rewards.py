"""Monetary referral wallet. All mutations share one transaction lock.

Rewards are direct rupee credits: bill value multiplied by the configured rate.
Rewards are POS-only and never paid out as cash.
"""
import json
import re
from decimal import Decimal, ROUND_HALF_UP
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select, text
from ..core.db import database
from ..models import Branch, POSCustomer, ReferralRewardEntry, Sale, SaleItem, SystemSetting, now
from ..core.security import current_user, require, scope
from ..core.schemas import SaleIn

router=APIRouter(prefix='/api/v1')

def cash(value):return Decimal(value).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)

class RewardSettings(BaseModel):
    model_config=ConfigDict(extra='forbid')
    enabled:bool=False
    retailer_percentage:Decimal=Field(default=Decimal('0'),ge=0,le=100,max_digits=5,decimal_places=2)
    wholesaler_percentage:Decimal=Field(default=Decimal('0'),ge=0,le=100,max_digits=5,decimal_places=2)
    eligible_purchases:int=Field(default=1,ge=1,le=100000)
    minimum_bill_amount:Decimal=Field(default=Decimal('0'),ge=0,le=1000000000,max_digits=12,decimal_places=2)

class PurchaseRewardSettings(BaseModel):
    model_config=ConfigDict(extra='forbid')
    enabled:bool=False
    retailer_minimum_bill_amount:Decimal=Field(default=Decimal('0'),ge=0,le=1000000000,max_digits=12,decimal_places=2)
    wholesaler_minimum_bill_amount:Decimal=Field(default=Decimal('0'),ge=0,le=1000000000,max_digits=12,decimal_places=2)
    retailer_percentage:Decimal=Field(default=Decimal('0'),ge=0,le=100,max_digits=5,decimal_places=2)
    wholesaler_percentage:Decimal=Field(default=Decimal('0'),ge=0,le=100,max_digits=5,decimal_places=2)
    @model_validator(mode='before')
    @classmethod
    def legacy_minimum(cls,value):
        if isinstance(value,dict) and 'minimum_bill_amount' in value:
            value=dict(value);minimum=value.pop('minimum_bill_amount')
            value.setdefault('retailer_minimum_bill_amount',minimum)
            value.setdefault('wholesaler_minimum_bill_amount',minimum)
        return value

def purchase_settings(db):
    row=db.get(SystemSetting,'purchase_rewards')
    return PurchaseRewardSettings.model_validate_json(row.value) if row else PurchaseRewardSettings()

REWARD_LABELS={'earn':'Referral reward earned','purchase_earn':'Purchase reward earned','redeem':'Reward discount used','return_credit':'Reward credit restored','earn_reversal':'Referral reward reversed','purchase_earn_reversal':'Purchase reward reversed'}

def settings(db):
    row=db.get(SystemSetting,'referral_rewards')
    if not row:return RewardSettings()
    data=json.loads(row.value)
    data.pop('point_value',None)  # Read older settings without changing existing credits.
    return RewardSettings.model_validate(data)

def lock_rewards(db):db.execute(text('SELECT pg_advisory_xact_lock(380038)'))

def ration_key(value):
    return re.sub(r'[\s-]+','',value or '').upper()

def card_expression():
    return func.upper(func.regexp_replace(func.coalesce(POSCustomer.ration_card_number,''),r'[\s-]+','','g'))

def set_ration_card(db,customer,value):
    """Called under the wallet lock, shared with sale reward posting."""
    key=ration_key(value)
    if key and not re.fullmatch(r'[A-Z0-9]{1,50}',key):
        raise HTTPException(422,'Ration card number must contain letters and digits only; spaces and hyphens are ignored.')
    old=ration_key(customer.ration_card_number)
    if old and key!=old:
        used=db.scalar(select(ReferralRewardEntry.id).where(ReferralRewardEntry.kind=='earn',
            (ReferralRewardEntry.buyer_id==customer.id)|(ReferralRewardEntry.mobile==customer.mobile)).limit(1))
        if used:raise HTTPException(409,'This ration card is linked to earned referral rewards and cannot be changed or removed during billing.')
    if key:
        duplicate=db.scalar(select(POSCustomer.id).where(POSCustomer.id!=customer.id,card_expression()==key).limit(1))
        if duplicate and key!=old:raise HTTPException(409,'This ration card is already registered to another customer. A family card can be registered only once for referral rewards.')
    customer.ration_card_number=key or None

def referral_identity(db,customer):
    if not customer.referred_by_mobile:return {'eligible':False,'reason':'No referring customer selected.'}
    referrer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==customer.referred_by_mobile))
    buyer_card=ration_key(customer.ration_card_number)
    referrer_card=ration_key(referrer.ration_card_number) if referrer else ''
    if not buyer_card or not referrer_card:
        return {'eligible':False,'reason':'Both buyer and referring customer must have a registered ration card to earn referral rewards.'}
    if not re.fullmatch(r'[A-Z0-9]{1,50}',buyer_card) or not re.fullmatch(r'[A-Z0-9]{1,50}',referrer_card):
        return {'eligible':False,'reason':'Correct the ration card details before earning referral rewards.'}
    if buyer_card==referrer_card:return {'eligible':False,'reason':'Referral rewards are not allowed within the same ration-card family.'}
    expression=card_expression()
    owners=db.execute(select(expression,func.count()).where(expression.in_([buyer_card,referrer_card])).group_by(expression)).all()
    if any(count!=1 for _,count in owners):return {'eligible':False,'reason':'Duplicate ration-card registrations must be resolved before referral rewards can be earned.'}
    return {'eligible':True,'reason':'Different, uniquely registered ration-card families.'}

def balance(db,mobile):
    return cash(db.scalar(select(func.coalesce(func.sum(ReferralRewardEntry.amount),0)).where(ReferralRewardEntry.mobile==mobile)) or 0)

def customer_reward_details(db,mobile,include_history=True):
    totals=dict(db.execute(select(ReferralRewardEntry.kind,func.sum(ReferralRewardEntry.amount)).where(ReferralRewardEntry.mobile==mobile).group_by(ReferralRewardEntry.kind)).all())
    value=cash(sum(totals.values(),Decimal(0)))
    labels=REWARD_LABELS
    history=[]
    statement=select(ReferralRewardEntry,Sale,Branch.name).join(Sale,Sale.id==ReferralRewardEntry.sale_id).join(Branch,Branch.id==Sale.branch_id).where(ReferralRewardEntry.mobile==mobile).order_by(ReferralRewardEntry.id.desc()).limit(200)
    for entry,sale,branch in (db.execute(statement).all() if include_history else []):
        history.append({'id':entry.id,'kind':entry.kind,'label':labels.get(entry.kind,entry.kind),'amount':str(entry.amount),'receipt':f'POS-{sale.id:06d}','customer_name':sale.customer_name,'branch_name':branch,'created_at':entry.created_at})
    return {'reward_balance':str(value),'reward_available':str(max(Decimal(0),value)),'rewards_earned':str(cash(totals.get('earn',0)+totals.get('purchase_earn',0))),'referral_rewards_earned':str(cash(totals.get('earn',0))),'purchase_rewards_earned':str(cash(totals.get('purchase_earn',0))),'rewards_used':str(cash(-totals.get('redeem',0))),'rewards_restored':str(cash(totals.get('return_credit',0))),'rewards_reversed':str(cash(-totals.get('earn_reversal',0)-totals.get('purchase_earn_reversal',0))),'rewards_history':history}

def validate_discount(db,mobile,subtotal,discount):
    discount=cash(discount)
    if discount>subtotal:raise HTTPException(422,'Reward discount cannot exceed the bill total.')
    if discount>max(Decimal(0),balance(db,mobile)):raise HTTPException(409,'The reward balance is insufficient. Refresh it and enter a smaller discount.')
    return discount

def allocate_discount(checked,discount):
    subtotal=sum((x['line_total'] for x in checked),Decimal(0))
    # Cumulative rounding guarantees exact allocation even for one-paisa lines.
    cumulative=Decimal(0);assigned=Decimal(0)
    for line in checked:
        cumulative+=line['line_total']
        target=cash(discount*cumulative/subtotal) if subtotal else Decimal(0)
        line['reward_discount']=target-assigned
        line['line_total']-=line['reward_discount'];assigned=target

def record_sale(db,sale,customer):
    if sale.reward_discount:
        db.add(ReferralRewardEntry(mobile=customer.mobile,sale_id=sale.id,buyer_id=customer.id,kind='redeem',amount=-sale.reward_discount,operation_key=f'redeem:{sale.id}',details={}))
    purchase_rule=purchase_settings(db)
    purchase_minimum=purchase_rule.wholesaler_minimum_bill_amount if sale.customer_type=='wholesaler' else purchase_rule.retailer_minimum_bill_amount
    if purchase_rule.enabled and sale.total>0 and sale.total>=purchase_minimum:
        rate=purchase_rule.wholesaler_percentage if sale.customer_type=='wholesaler' else purchase_rule.retailer_percentage
        amount=cash(sale.total*rate/100)
        if amount>0:
            db.add(ReferralRewardEntry(mobile=customer.mobile,sale_id=sale.id,buyer_id=customer.id,kind='purchase_earn',amount=amount,operation_key=f'purchase-earn:{sale.id}',details={'percentage':str(rate),'customer_type':sale.customer_type,'basis':str(sale.total),'minimum_bill_amount':str(purchase_minimum)}))
    rule=settings(db)
    if not rule.enabled or not customer.referred_by_mobile or sale.total<=0:return
    if sale.total<rule.minimum_bill_amount:return
    if not referral_identity(db,customer)['eligible']:return
    rate=rule.wholesaler_percentage if sale.customer_type=='wholesaler' else rule.retailer_percentage
    if rate<=0:return
    buyer_card=ration_key(customer.ration_card_number)
    referrer=db.scalar(select(POSCustomer).where(POSCustomer.mobile==customer.referred_by_mobile))
    count=db.scalar(select(func.count()).select_from(ReferralRewardEntry).where(
        (ReferralRewardEntry.buyer_id==customer.id)|(ReferralRewardEntry.details['buyer_ration_key'].as_string()==buyer_card),ReferralRewardEntry.kind=='earn'))
    if count>=rule.eligible_purchases:return
    amount=cash(sale.total*rate/100)
    db.add(ReferralRewardEntry(mobile=customer.referred_by_mobile,sale_id=sale.id,buyer_id=customer.id,kind='earn',amount=amount,operation_key=f'earn:{sale.id}',details={'percentage':str(rate),'customer_type':sale.customer_type,'basis':str(sale.total),'minimum_bill_amount':str(rule.minimum_bill_amount),'eligible_purchase':count+1,'buyer_ration_key':buyer_card,'referrer_ration_key':ration_key(referrer.ration_card_number)}))

def return_values(item,quantity):
    """Cash return and restored rewards: cumulative rounding prevents over-refunds."""
    before=item.returned;after=before+quantity
    def portion(value,q):return cash(value*q/item.quantity)
    return (portion(item.line_total,after)-portion(item.line_total,before),
            portion(item.reward_discount,after)-portion(item.reward_discount,before))

def adjust_return(db,sale):
    db.flush()
    restored=sum((cash(item.reward_discount*item.returned/item.quantity) for item in db.scalars(select(SaleItem).where(SaleItem.sale_id==sale.id))),Decimal(0))
    previous=db.scalar(select(func.coalesce(func.sum(ReferralRewardEntry.amount),0)).where(ReferralRewardEntry.sale_id==sale.id,ReferralRewardEntry.kind=='return_credit')) or Decimal(0)
    if restored>previous:
        db.add(ReferralRewardEntry(mobile=sale.customer_mobile,sale_id=sale.id,buyer_id=sale.customer_id,kind='return_credit',amount=restored-previous,operation_key=f'restore:{sale.id}:{restored}',details={'reason':'Reward discount restored on returned items; not a cash refund.'}))
    earned_rows=db.scalars(select(ReferralRewardEntry).where(ReferralRewardEntry.sale_id==sale.id,ReferralRewardEntry.kind.in_(('earn','purchase_earn')))).all()
    for earned in earned_rows:
        reversal_kind='earn_reversal' if earned.kind=='earn' else 'purchase_earn_reversal'
        prefix='reverse' if earned.kind=='earn' else 'purchase-reverse'
        target=cash(earned.amount*min(sale.refunded,sale.total)/sale.total) if sale.total else earned.amount
        if sale.total-sale.refunded<Decimal(earned.details.get('minimum_bill_amount','0')):target=earned.amount
        reversed_amount=-(db.scalar(select(func.coalesce(func.sum(ReferralRewardEntry.amount),0)).where(ReferralRewardEntry.sale_id==sale.id,ReferralRewardEntry.kind==reversal_kind)) or Decimal(0))
        if target>reversed_amount:
            db.add(ReferralRewardEntry(mobile=earned.mobile,sale_id=sale.id,buyer_id=sale.customer_id,kind=reversal_kind,amount=-(target-reversed_amount),operation_key=f'{prefix}:{sale.id}:{target}',details={'reason':'Referred purchase returned.' if earned.kind=='earn' else 'Reward-earning purchase returned.'}))

@router.get('/admin/settings/purchase-rewards')
def get_purchase_settings(user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    return purchase_settings(db).model_dump(mode='json')

@router.put('/admin/settings/purchase-rewards')
def save_purchase_settings(data:PurchaseRewardSettings,user=Depends(current_user),db=Depends(database)):
    require(user,('admin',));lock_rewards(db)
    from ..core.services import audit
    before=purchase_settings(db).model_dump(mode='json')
    for field in ('retailer_minimum_bill_amount','wholesaler_minimum_bill_amount'):
        if field not in data.model_fields_set:setattr(data,field,Decimal(before[field]))
    row=db.get(SystemSetting,'purchase_rewards')
    if not row:row=SystemSetting(key='purchase_rewards',value='{}',updated_by=user.id);db.add(row)
    row.value=data.model_dump_json();row.updated_by=user.id;row.updated_at=now()
    audit(db,user,'settings.purchase_rewards.update','purchase_rewards',before=before,after=data.model_dump(mode='json'))
    return data.model_dump(mode='json')

@router.get('/admin/settings/referral-rewards')
def get_settings(user=Depends(current_user),db=Depends(database)):
    require(user,('admin',));return settings(db).model_dump(mode='json')

@router.put('/admin/settings/referral-rewards')
def save_settings(data:RewardSettings,user=Depends(current_user),db=Depends(database)):
    require(user,('admin',));lock_rewards(db)
    from ..core.services import audit
    row=db.get(SystemSetting,'referral_rewards');before=settings(db).model_dump(mode='json')
    if 'minimum_bill_amount' not in data.model_fields_set:data.minimum_bill_amount=Decimal(before['minimum_bill_amount'])
    if not row:row=SystemSetting(key='referral_rewards',value='{}',updated_by=user.id);db.add(row)
    row.value=data.model_dump_json();row.updated_by=user.id;row.updated_at=now()
    audit(db,user,'settings.referral_rewards.update','referral_rewards',before=before,after=data.model_dump(mode='json'))
    return data.model_dump(mode='json')

@router.get('/pos/rewards/balance')
def get_balance(mobile:str=Query(pattern=r'^[6-9][0-9]{9}$'),user=Depends(current_user),db=Depends(database)):
    require(user,('admin','manager','cashier'))
    value=balance(db,mobile)
    return {'balance':str(value),'available':str(max(Decimal(0),value))}

@router.post('/pos/rewards/quote')
def quote(data:SaleIn,user=Depends(current_user),db=Depends(database)):
    scope(user,data.branch_id,('manager','cashier'))
    from ..core.services import get_or_404, lines
    customer=get_or_404(db,POSCustomer,data.customer_id)
    if customer.mobile!=data.customer_mobile:raise HTTPException(422,'Confirm the correct customer before billing.')
    if data.customer_type and data.customer_type!=customer.customer_type:raise HTTPException(409,'Customer type changed. Confirm the customer again.')
    checked=lines(db,data.items,customer.customer_type)
    subtotal=sum((x['line_total'] for x in checked),Decimal(0))
    items=[{'variant_id':x['variant_id'],'price':str(x['price']),'line_total':str(x['line_total'])} for x in checked]
    from ..core.services import sale_offer
    promotion=sale_offer(db,data,customer,checked,hints=True)
    offer=promotion['offer'];payable=subtotal-promotion['discount']
    discount=validate_discount(db,customer.mobile,payable,data.reward_discount)
    return {'subtotal':str(subtotal),'offer_name':offer.name if offer else None,'offer_discount':str(promotion['discount']),'offer_message':promotion['message'],'offer_hints':promotion['hints'],'discount':str(discount),'total':str(payable-discount),'balance':str(balance(db,customer.mobile)),'remaining_balance':str(balance(db,customer.mobile)-discount),'items':items}
