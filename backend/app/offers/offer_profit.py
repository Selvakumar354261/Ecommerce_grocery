"""Does an offer still leave a profit? Only administrators ever see these numbers.

Every product of the offer is priced on the bill where it earns the least: the smallest
one that gets the offer, at each quantity price, for each kind of customer who may use
it. If none of those lose money, no larger or mixed bill does. The goods of one offer are
judged together, so a free item is fine while the paid ones still cover its cost.
"""
from collections import namedtuple
from decimal import Decimal, ROUND_CEILING, ROUND_DOWN

from sqlalchemy import select

from ..models import POSCustomer, Product, Variant
from .offers import PAISA, ZERO, cash, fits, has_gift, in_scope, is_gift, option_name
from ..core.services import pos_price
from ..catalogue.units import mix_group

LABEL={'retailer':'Retail','wholesaler':'Wholesale'}
SHOWN=60
# One selling option at one of its quantity prices, starting from quantity `start`.
Good=namedtuple('Good','variant name line customer start price cost')
# One bill: what it brings in without the offer, what the goods cost, and the saving per unit of the offer's value.
Bill=namedtuple('Bill','good sales cost per_value value step companion quantity')


def ceil(value,step=PAISA):return (value/step).to_integral_value(ROUND_CEILING)*step
def percent(part,whole):return str((part/whole*100).quantize(Decimal('.1'))) if whole>0 else None


def goods(db):
    """Everything on sale, once per customer kind and quantity price."""
    result=[]
    for v,p in db.execute(select(Variant,Product).join(Product,Product.id==Variant.product_id).where(Variant.active==True,Product.active==True,Variant.price>0).order_by(Variant.id)):
        line={'variant_id':v.id,'product_id':p.id,'category':p.category,'unit':v.unit,'step':v.step}
        for customer,base,slabs in (('retailer',v.price,v.retail_price_slabs),('wholesaler',v.wholesale_price,v.wholesale_price_slabs)):
            if not base:continue
            starts={v.min_qty,*(v.min_qty+ceil(max(ZERO,Decimal(str(s['from_qty']))-v.min_qty),v.step) for s in slabs or [])}
            result+=[Good(v,option_name(v,p),line,customer,q,pos_price(v,customer,q),v.cost_price) for q in sorted(starts) if q<=v.max_qty]
    return result


def buyers(db,offer):
    """Whose prices this offer can meet. The online shop sells at the retail price to everyone."""
    kinds=set()
    if offer.channel!='online':
        if offer.customer_group in LABEL:kinds={offer.customer_group}
        elif offer.customer_group=='selected':
            known=dict(db.execute(select(POSCustomer.mobile,POSCustomer.customer_type).where(POSCustomer.mobile.in_(offer.customer_mobiles))).all())
            kinds={known.get(x,'retailer') for x in offer.customer_mobiles}
        else:kinds=set(LABEL)
    return kinds if offer.channel=='counter' else kinds|{'retailer'}


def spending_bills(offer,scoped):
    """Percent, rupees and spending steps."""
    rules=offer.rules
    if offer.discount_type=='tiers':steps=[(Decimal(t['spend']),t['kind'],Decimal(t['value'])) for t in rules['tiers']]
    else:steps=[(Decimal(offer.min_spend),'each' if rules.get('per_item') else offer.discount_type,offer.value)]
    for good in scoped:
        for index,(spend,kind,value) in enumerate(steps):
            sales=max(spend,good.price*good.start)
            if index+1<len(steps) and sales>=steps[index+1][0]:continue   # Such a bill is already on the next step.
            quantity=sales/good.price
            yield Bill(good,sales,quantity*good.cost,{'percent':sales/100,'each':quantity,'fixed':Decimal(1)}[kind],value,index,None,quantity)


def buy_get_bills(offer,here,scoped):
    rules=offer.rules;buy,get=Decimal(rules['buy_quantity']),Decimal(rules['get_quantity']);limit=rules.get('max_per_bill') or 10**9
    if has_gift(offer):
        gifts=[g for g in here if is_gift(offer,g.line) and g.cost is not None]
        if not gifts:return
        gift=min(gifts,key=lambda g:g.price*(100-offer.value)/100-g.cost)
        for good in scoped:
            if is_gift(offer,good.line):continue
            bought=ceil(good.start,buy)
            if bought>good.variant.max_qty:continue
            price=pos_price(good.variant,good.customer,bought);free=min(bought//buy,limit)*get
            yield Bill(good,bought*price+free*gift.price,bought*good.cost+free*gift.cost,free*gift.price/100,offer.value,0,gift.name,bought+free)
    elif rules.get('mix'):
        # The cheapest is free, so beside each product stands the least profitable one that costs at least as much.
        # Going from the dearest down, equal prices count together, so one pass finds that product for every price.
        cheapest={};group=lambda g:mix_group(g.line['unit'],g.line['step'])
        for good in sorted(scoped,key=lambda g:(-g.price,g.price-g.cost)):
            paid=cheapest.get(group(good))
            if paid is None or good.price-good.cost<paid.price-paid.cost:paid=cheapest[group(good)]=good
            yield Bill(good,buy*paid.price+get*good.price,buy*paid.cost+get*good.cost,get*good.price/100,offer.value,0,paid.name if paid.variant.id!=good.variant.id else None,buy+get)
    else:
        for good in scoped:
            quantity=ceil(good.start,buy+get)
            if quantity>good.variant.max_qty:continue
            price=pos_price(good.variant,good.customer,quantity)
            yield Bill(good,quantity*price,quantity*good.cost,min(quantity//(buy+get),limit)*get*price/100,offer.value,0,None,quantity)


def outcome(offer,bill):
    saving=min(bill.value*bill.per_value,bill.sales)
    if offer.max_discount is not None:saving=min(saving,offer.max_discount)
    return bill.sales-saving,bill.sales-saving-bill.cost

def largest(offer,bill):
    """The highest value of the offer that keeps this bill out of a loss, or None when any value does."""
    room=bill.sales-bill.cost
    return None if offer.max_discount is not None and offer.max_discount<=room else room/bill.per_value


def before(good):
    return {'variant_id':good.variant.id,'name':good.name,'unit':good.variant.unit,'customer':LABEL[good.customer],'price':str(good.price),'cost':None if good.cost is None else str(good.cost),
        'before':None if good.cost is None else percent(good.price-good.cost,good.price),'after':None,'after_price':None,'profit':None,'companion':None}


def combo(offer,book,kinds):
    worst=None
    for customer in sorted(kinds):
        items=[];usual=cost=ZERO;known=True
        for slot in offer.rules['combo']:
            need=Decimal(slot['quantity']);found=[g for g in book if g.customer==customer and fits(slot,g.line) and g.start<=max(need,g.variant.min_qty)]
            if not found:break
            known=known and all(g.cost is not None for g in found)
            # Any size may be on the bill, so the most expensive one to buy counts, at its price for this quantity.
            pick=max(found,key=lambda g:(g.cost or ZERO,g.start))
            items.append({**before(pick),'state':'item','quantity':format(need.normalize(),'f')});usual+=need*pick.price;cost+=need*(pick.cost or ZERO)
        if len(items)<len(offer.rules['combo']):continue
        pays=min(usual,offer.value if offer.max_discount is None else max(offer.value,usual-offer.max_discount))
        state='loss' if pays<usual and pays<cost else 'ok' if known else 'unknown'
        total={'customer':LABEL[customer],'usual':str(cash(usual)),'cost':str(cash(cost)) if known else None,'pays':str(cash(pays)),'profit':str(cash(pays-cost)) if known else None,'percent':percent(pays-cost,pays) if known else None}
        rank=({'loss':0,'unknown':1,'ok':2}[state],pays-cost)
        if worst is None or rank<worst[0]:worst=(rank,state,items,total,cost)
    if worst is None:return {'safe':0,'loss':0,'unknown':0,'safe_values':None,'losing_ids':[],'rows':[],'total':None}
    _,state,items,total,cost=worst
    return {'safe':int(state=='ok'),'loss':int(state=='loss'),'unknown':int(state=='unknown'),'safe_values':[str(ceil(cost))] if state=='loss' else None,'losing_ids':[],'rows':items,'total':total}


def report(db,offer,book=None):
    """What is left of the profit: one row per selling option, the worst case of each, losses first."""
    book=goods(db) if book is None else book;kinds=buyers(db,offer);kind=offer.discount_type
    if kind=='combo':return combo(offer,book,kinds)
    rows={};limits={}
    for customer in sorted(kinds):
        here=[g for g in book if g.customer==customer];scoped=[g for g in here if in_scope(offer,g.line)];known=[g for g in scoped if g.cost is not None]
        for good in here:
            # A free product without a cost price leaves the offer just as unchecked as a bought one.
            if good.cost is None and (in_scope(offer,good.line) or has_gift(offer) and is_gift(offer,good.line)):rows.setdefault(good.variant.id,((3,ZERO),{**before(good),'state':'unknown'}))
        for bill in buy_get_bills(offer,here,known) if kind=='buy_get' else spending_bills(offer,known):
            pays,profit=outcome(offer,bill);state='loss' if profit<-PAISA/2 else 'ok'
            limit=largest(offer,bill)
            if limit is not None:limits[bill.step]=min(limit,limits.get(bill.step,limit))
            rank=(0 if state=='loss' else 1,profit/pays if pays>0 else Decimal(-10**9))
            ident=bill.good.variant.id
            if ident in rows and rows[ident][0]<=rank:continue
            rows[ident]=(rank,{**before(bill.good),'state':state,'after':percent(profit,pays),'after_price':str(cash(pays/bill.quantity)),'profit':str(cash(profit/bill.quantity)),'companion':bill.companion})
    ordered=[x for _,x in sorted(rows.values(),key=lambda x:(x[0],x[1]['name']))];count={s:sum(x['state']==s for x in ordered) for s in ('ok','loss','unknown')}
    values=[str(max(ZERO,limits[i]).quantize(PAISA,rounding=ROUND_DOWN)) if i in limits else None for i in range(len(offer.rules['tiers']) if kind=='tiers' else 1)]
    return {'safe':count['ok'],'loss':count['loss'],'unknown':count['unknown'],'safe_values':values if count['loss'] else None,
        'losing_ids':[x['variant_id'] for x in ordered if x['state']=='loss'],'rows':ordered[:SHOWN],'total':None}


def refusal(result):
    """Why a loss-making offer is not saved, or ''."""
    if not result['loss']:return ''
    if result['total']:return f'This combo would lose money: the goods cost ₹{result["total"]["cost"] or result["safe_values"][0]}. Set a higher price, or pause the offer.'
    names=[x['name'] for x in result['rows'] if x['state']=='loss'];more=result['loss']-len(names[:3])
    return f'This offer would lose money on {", ".join(names[:3])}{f" and {more} more" if more else ""}. Lower the discount, take these products out, or pause the offer.'
