"""Sales & reports: every figure and record for chosen dates, beside another period.

The rules match the dashboard, so both screens always show the same sales:
- a return or exchange changes the day of the original bill, not the day it came back;
- an online order counts once it is completed, on the day it was placed;
- days are days in India.
"""
import re
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import Numeric, String, cast, exists, func, literal, literal_column, null, or_, select, union_all

from ..core.db import database
from ..core.pagination import PageQuery
from ..core.security import current_user, require, scope
from ..core.services import money
from ..models import Branch, Order, OrderCollection, OrderItem, Product, ReturnExchange, Sale, SaleItem, SalePayment, User, Variant
from .excel import MEDIA, Percent, workbook

router=APIRouter(prefix='/api/v1/reports/sales',tags=['Sales reports'])
IST=timezone(timedelta(hours=5,minutes=30))
ZERO=Decimal(0)
MAX_BILLS=50_000
INDIA=literal_column("'Asia/Kolkata'")
METHODS={'cash':'Cash','upi':'UPI','card':'Card','split':'Split','rewards':'Rewards','unknown':'Not recorded'}


def today():return datetime.now(IST).date()
def midnight(day):return datetime.combine(day,time.min,IST)

class Dates:
    """The chosen dates and, when asked, the dates to compare them with."""
    def __init__(self,start:date,end:date,compare_start:date|None=None,compare_end:date|None=None,branch_id:int|None=Query(default=None,gt=0),user:User=Depends(current_user)):
        require(user,('admin','manager'))
        if branch_id:scope(user,branch_id,('admin','manager'))
        if (compare_start is None)!=(compare_end is None):raise HTTPException(422,'Choose both dates to compare with.')
        for a,b in ((start,end),(compare_start,compare_end)):
            if a is None:continue
            if a>b:raise HTTPException(422,'The start date must not be after the end date.')
            if a.year<2000 or b>today():raise HTTPException(422,'Choose dates from 2000 up to today.')
            if (b-a).days>365:raise HTTPException(422,'Choose a period of up to one year.')
        self.user=user;self.branch=branch_id if user.role=='admin' else user.branch_id
        self.span=(start,end);self.before=(compare_start,compare_end) if compare_start else None

    def pick(self,statement,model,span):
        """Only this branch and these days."""
        statement=statement.where(model.created_at>=midnight(span[0]),model.created_at<midnight(span[1]+timedelta(days=1)))
        return statement.where(model.branch_id==self.branch) if self.branch else statement


def figures(db,dates,span):
    """Totals, and the same totals for each day and each hour of the day."""
    keys=('pos','online','returns','exchanged','offers','rewards','delivery','bills','orders')
    blank=lambda:{k:0 if k in ('bills','orders') else ZERO for k in keys}
    days={span[0]+timedelta(days=i):blank() for i in range((span[1]-span[0]).days+1)};hours=[blank() for _ in range(24)];total=blank()
    def add(model,columns,source=None):
        local=func.timezone(INDIA,model.created_at);day,hour=func.date(local),func.extract('hour',local)
        q=select(day,hour,*columns.values()).select_from(model if source is None else source).group_by(day,hour)
        for d,h,*values in db.execute(dates.pick(q,model,span)):
            for name,value in zip(columns,values):
                for row in (days[d],hours[int(h)],total):row[name]+=value or 0
    add(Sale,{'pos':func.sum(Sale.total-Sale.refunded),'returns':func.sum(Sale.refunded),'offers':func.sum(Sale.offer_discount),'rewards':func.sum(Sale.reward_discount),'bills':func.count()})
    swapped=ReturnExchange.__table__.join(Sale.__table__,Sale.id==ReturnExchange.sale_id)
    add(Sale,{'pos':func.sum(ReturnExchange.replacement_total),'exchanged':func.sum(ReturnExchange.replacement_total)},swapped)
    done=Order.status=='completed'
    add(Order,{'online':func.sum(Order.total).filter(done),'offers':func.sum(Order.discount).filter(done),'delivery':func.sum(Order.delivery_fee).filter(done),'orders':func.count().filter(done)})
    for row in (total,*days.values(),*hours):row['net']=row['pos']+row['online']
    phones=union_all(dates.pick(select(Sale.customer_mobile.label('phone')),Sale,span),dates.pick(select(func.right(func.regexp_replace(Order.phone,'[^0-9]','','g'),10)).where(done),Order,span)).subquery()
    total['customers']=db.scalar(select(func.count(func.distinct(phones.c.phone))))
    count=total['bills']+total['orders'];total['average']=money(total['net']/count) if count else ZERO
    return {'total':total,'days':[{'day':d.isoformat(),**row} for d,row in days.items()],'hours':[{'hour':h,**row} for h,row in enumerate(hours)]}


def product_sales(db,dates,span):
    """variant -> [quantity, money], after returns, discounts and exchanges. Delivery charges are not part of any product."""
    sold={}
    def add(ident,quantity,value):
        row=sold.setdefault(ident,[ZERO,ZERO]);row[0]+=quantity;row[1]+=value
    # Rounded per line exactly like the refund itself, so products add up to the bills.
    kept=SaleItem.line_total-func.round(SaleItem.line_total*SaleItem.returned/SaleItem.quantity,2)
    for row in db.execute(dates.pick(select(SaleItem.variant_id,func.sum(SaleItem.quantity-SaleItem.returned),func.sum(kept)).join(Sale,Sale.id==SaleItem.sale_id).where(SaleItem.quantity>0),Sale,span).group_by(SaleItem.variant_id)):add(*row)
    # An offer on an online order is kept on the order, so each line takes its share.
    paid=OrderItem.line_total*(1-Order.discount/func.nullif(Order.subtotal,0))
    for row in db.execute(dates.pick(select(OrderItem.variant_id,func.sum(OrderItem.quantity),func.sum(func.coalesce(paid,0))).join(Order,Order.id==OrderItem.order_id).where(Order.status=='completed'),Order,span).group_by(OrderItem.variant_id)):add(*row)
    for items in db.scalars(dates.pick(select(ReturnExchange.replacement_items).join(Sale,Sale.id==ReturnExchange.sale_id),Sale,span)):
        for x in items:add(x['variant_id'],Decimal(x['quantity']),Decimal(x['line_total']))
    return sold


def payments(db,dates,span):
    """How bills were paid when they were made, before any return: method -> [bills, money]."""
    out={k:[0,ZERO] for k in ('cash','upi','card','unknown')}
    for method,count,value in db.execute(dates.pick(select(SalePayment.method,func.count(),func.sum(SalePayment.amount)).join(Sale,Sale.id==SalePayment.sale_id),Sale,span).group_by(SalePayment.method)):
        row=out.setdefault(method,[0,ZERO]);row[0]+=count;row[1]+=value
    for parts,value in db.execute(dates.pick(select(OrderCollection.payments,Order.total).select_from(Order).outerjoin(OrderCollection,OrderCollection.order_id==Order.id).where(Order.status=='completed'),Order,span)):
        for part in parts or [{'method':'unknown','amount':value}]:
            row=out.setdefault(part['method'],[0,ZERO]);row[0]+=1;row[1]+=Decimal(part['amount'])
    return out


def people(db,dates,span,column,online):
    """branch or cashier -> [bills, money], after returns and exchanges."""
    out={}
    swapped=select(func.coalesce(func.sum(ReturnExchange.replacement_total),0)).where(ReturnExchange.sale_id==Sale.id).correlate(Sale).scalar_subquery()
    parts=[dates.pick(select(column,Sale.total-Sale.refunded+swapped),Sale,span)]
    if online:parts.append(dates.pick(select(Order.branch_id,Order.total).where(Order.status=='completed'),Order,span))
    rows=union_all(*parts).subquery();who,value=rows.c
    for ident,count,total in db.execute(select(who,func.count(),func.sum(value)).group_by(who)):out[ident]=[count,total]
    return out


def side_by_side(now,before,names,extra=lambda k:{}):
    """Rows for everything seen in either period, biggest first."""
    empty=(0,ZERO)
    rows=[{'id':k,'name':names.get(k,str(k)),**extra(k),'count':now.get(k,empty)[0],'total':money(now.get(k,empty)[1]),
        'before_count':before.get(k,empty)[0] if before is not None else None,'before_total':money(before.get(k,empty)[1]) if before is not None else None} for k in {**now,**(before or {})}]
    rows=[r for r in rows if r['count'] or r['total'] or r['before_count'] or r['before_total']]
    return sorted(rows,key=lambda r:(-r['total'],-(r['before_total'] or 0),r['name']))


def build(db,dates):
    spans=(dates.span,dates.before)
    each=lambda f,*rest:[f(db,dates,s,*rest) if s else None for s in spans]
    now,before=each(figures);sold=each(product_sales)
    known={v.id:(v,p) for v,p in db.execute(select(Variant,Product).join(Product,Product.id==Variant.product_id).where(Variant.id.in_({k for s in sold for k in s or ()})))}
    products=side_by_side(*sold,{k:p.name for k,(_,p) in known.items()},lambda k:{'label':known[k][0].label,'unit':known[k][0].unit,'sku':known[k][0].sku,'group':known[k][1].category})
    def grouped(source):
        if source is None:return None
        out={}
        for k,(_,value) in source.items():
            row=out.setdefault(known[k][1].category,[0,ZERO]);row[0]+=1;row[1]+=value
        return out
    groups=[grouped(s) for s in sold]
    result={'range':{'start':dates.span[0],'end':dates.span[1]},'compare':{'start':dates.before[0],'end':dates.before[1]} if dates.before else None,'now':now,'before':before,
        'products':products,'groups':side_by_side(*groups,{}),'payments':side_by_side(*each(payments),METHODS),
        'cashiers':side_by_side(*each(people,Sale.actor_id,False),dict(db.execute(select(User.id,User.name).where(User.role!='customer')).all())),
        'branches':[] if dates.branch else side_by_side(*each(people,Sale.branch_id,True),dict(db.execute(select(Branch.id,Branch.name)).all()))}
    if dates.user.role=='admin':
        # Today's cost prices, because a bill does not remember what its goods cost.
        def profit(source):
            if source is None:return None
            costed=[(q,value,known[k][0].cost_price) for k,(q,value) in source.items() if known[k][0].cost_price is not None]
            return {'amount':money(sum((value-q*cost for q,value,cost in costed),ZERO)),'sales':money(sum((x[1] for x in costed),ZERO)),'all_sales':money(sum((v for _,v in source.values()),ZERO))}
        result['profit']=[profit(s) for s in sold]
    return result


@router.get('/summary')
def summary(dates:Dates=Depends(),db=Depends(database)):return build(db,dates)


def bill_rows(dates,span):
    """In-store bills and completed online orders as one list."""
    swapped=select(func.coalesce(func.sum(ReturnExchange.replacement_total),0)).where(ReturnExchange.sale_id==Sale.id).correlate(Sale).scalar_subquery()
    amount=lambda x:cast(x,Numeric(14,2))
    pos=dates.pick(select(literal('pos').label('kind'),Sale.id.label('id'),Sale.created_at.label('created_at'),Sale.branch_id.label('branch_id'),Sale.customer_name.label('customer'),Sale.customer_mobile.label('mobile'),
        Sale.actor_id.label('actor_id'),cast(func.coalesce(select(literal('rewards')).where(Sale.total==0).scalar_subquery(),Sale.payment_method),String).label('payment'),
        amount(Sale.offer_discount+Sale.reward_discount).label('discount'),amount(literal(0)).label('delivery'),amount(Sale.total).label('billed'),amount(Sale.refunded).label('returned'),amount(swapped).label('exchanged'),amount(Sale.total-Sale.refunded+swapped).label('net')),Sale,span)
    online=dates.pick(select(literal('online'),Order.id,Order.created_at,Order.branch_id,User.name,Order.phone,cast(null(),Sale.actor_id.type),cast(func.coalesce(OrderCollection.payment_method,'unknown'),String),
        amount(Order.discount),amount(Order.delivery_fee),amount(Order.total),amount(literal(0)),amount(literal(0)),amount(Order.total)).select_from(Order).join(User,User.id==Order.user_id).outerjoin(OrderCollection,OrderCollection.order_id==Order.id).where(Order.status=='completed'),Order,span)
    return union_all(pos,online).subquery()

def number(kind,ident):return f"{'POS' if kind=='pos' else 'ORD'}-{ident:06d}"


@router.get('/records')
def records(kind:Literal['','pos','online']='',payment:Literal['','cash','upi','card','split','rewards','unknown']='',returned:bool=False,search:str=Query(default='',max_length=120),
        sort:Literal['newest','oldest','highest','lowest']='newest',dates:Dates=Depends(),db=Depends(database),paging:PageQuery=Depends(PageQuery)):
    b=bill_rows(dates,dates.span);q=select(b)
    if kind:q=q.where(b.c.kind==kind)
    if payment:q=q.where(b.c.payment==payment)
    if returned:q=q.where(or_(b.c.returned>0,b.c.exchanged>0))
    words=search.strip()
    if words:
        coded=re.fullmatch(r'(POS|ORD)-?0*(\d{1,9})',words,re.I)
        if coded:q=q.where(b.c.kind==('pos' if coded[1].upper()=='POS' else 'online'),b.c.id==int(coded[2]))
        else:
            like='%'+re.sub(r'([\\%_])',r'\\\1',words)+'%'
            q=q.where(or_(b.c.customer.ilike(like,escape='\\'),b.c.mobile.ilike(like,escape='\\'),
                (b.c.kind=='pos')&exists().where(SaleItem.sale_id==b.c.id,SaleItem.name.ilike(like,escape='\\')),
                (b.c.kind=='online')&exists().where(OrderItem.order_id==b.c.id,OrderItem.name.ilike(like,escape='\\'))))
    found=q.subquery();net=db.scalar(select(func.coalesce(func.sum(found.c.net),0)))
    order={'newest':(b.c.created_at.desc(),),'oldest':(b.c.created_at,),'highest':(b.c.net.desc(),b.c.created_at.desc()),'lowest':(b.c.net,b.c.created_at.desc())}[sort]
    names=dict(db.execute(select(Branch.id,Branch.name)).all());staff=dict(db.execute(select(User.id,User.name).where(User.role!='customer')).all())
    rows=[{**r,'number':number(r['kind'],r['id']),'branch':names.get(r['branch_id'],''),'cashier':staff.get(r['actor_id'])} for r in map(dict,db.execute(paging.query(db,q.order_by(*order,b.c.kind,b.c.id.desc()),200)).mappings())]
    return paging.result(rows,net=net)


def week_start(day):
    """Weeks run Sunday to Saturday, like the calendar on the page."""
    return day-timedelta(days=(day.weekday()+1)%7)

def by_period(days,unit):
    """Adds days up into weeks or months that stay inside the chosen dates."""
    out={}
    for row in days:
        day=date.fromisoformat(row['day']);key=day if unit=='day' else week_start(day) if unit=='week' else day.replace(day=1)
        found=out.setdefault(key,{'start':day,'end':day});found['end']=day
        for name,value in row.items():
            if name!='day':found[name]=found.get(name,0)+value
    return list(out.values())


@router.get('/export')
def export(dates:Dates=Depends(),db=Depends(database)):
    """Everything on the page, and every bill and item, as one Excel workbook."""
    data=build(db,dates);now=data['now'];before=data['before'];t=now['total']
    if t['bills']+t['orders']>MAX_BILLS:raise HTTPException(422,f'These dates hold more than {MAX_BILLS:,} bills. Choose fewer days for the Excel file.')
    def change(a,b):return None if b is None or b<=0 else Percent((a-b)/b)
    def pair(a,b):return (a,) if before is None else (a,b,change(a,b))
    # Without a comparison the extra headings are left out.
    versus=lambda name:(name,) if before is None else (name,'Compared with','Change')
    span=lambda r:f"{r['start']:%d-%b-%Y} to {r['end']:%d-%b-%Y}"
    lines=[('Net sales','net'),('In-store','pos'),('Online','online'),('Goods returned','returns'),('New goods given in exchange','exchanged'),('Offer discounts given','offers'),('Reward discounts given','rewards'),('Delivery charges','delivery'),('In-store bills','bills'),('Online orders','orders'),('Average bill','average'),('Customers','customers')]
    summary=[('Dates',span(data['range']),*(() if before is None else (span(data['compare']),None)))]+[(name,*pair(t[k],before['total'][k] if before else None)) for name,k in lines]
    def period(unit):
        head=('Date',) if unit=='day' else ('From','To')
        return ({'day':'Date wise','week':'Week wise','month':'Month wise'}[unit],(*head,'In-store bills','Online orders','In-store','Online','Goods returned','Exchanged','Discounts','Delivery charges','Net sales'),
            [(*((r['start'],) if unit=='day' else (r['start'],r['end'])),r['bills'],r['orders'],r['pos'],r['online'],r['returns'],r['exchanged'],r['offers']+r['rewards'],r['delivery'],r['net']) for r in by_period(now['days'],unit)])
    def ranking(name,key,label,count):return (name,(label,count,*versus('Net sales')),[(r['name'],r['count'],*pair(r['total'],r['before_total'])) for r in data[key]])
    staff=dict(db.execute(select(User.id,User.name).where(User.role!='customer')).all());branches=dict(db.execute(select(Branch.id,Branch.name)).all())
    local=lambda x:x.astimezone(IST).replace(tzinfo=None)
    b=bill_rows(dates,dates.span)
    bills=[(number(r.kind,r.id),local(r.created_at),'In-store' if r.kind=='pos' else 'Online',branches.get(r.branch_id,''),r.customer,r.mobile,staff.get(r.actor_id,''),METHODS.get(r.payment,r.payment),r.discount,r.delivery,r.billed,r.returned,r.exchanged,r.net) for r in db.execute(select(b).order_by(b.c.created_at,b.c.kind,b.c.id))]
    items=[(number('pos',r[0]),local(r[1]),r[2],float(r[3]),r[4],float(r[5]),r[6],r[7]) for r in db.execute(dates.pick(select(Sale.id,Sale.created_at,SaleItem.name,SaleItem.quantity,SaleItem.unit,SaleItem.returned,SaleItem.price,SaleItem.line_total).join(SaleItem,SaleItem.sale_id==Sale.id),Sale,dates.span).order_by(Sale.id,SaleItem.id))]
    items+=[(number('online',r[0]),local(r[1]),r[2],float(r[3]),r[4],0,r[5],r[6]) for r in db.execute(dates.pick(select(Order.id,Order.created_at,OrderItem.name,OrderItem.quantity,OrderItem.unit,OrderItem.price,OrderItem.line_total).join(OrderItem,OrderItem.order_id==Order.id).where(Order.status=='completed'),Order,dates.span).order_by(Order.id,OrderItem.id))]
    sheets=[('Summary',('Figure','These dates') if before is None else ('Figure','These dates','Compared with','Change'),summary),period('day'),period('week'),period('month'),
        ('Products',('Product','Size','SKU','Group','Quantity','Unit',*versus('Net sales')),[(r['name'],r['label'],r['sku'],r['group'],float(r['count']),r['unit'],*pair(r['total'],r['before_total'])) for r in data['products']]),
        ranking('Groups','groups','Group','Products sold'),*([ranking('Branches','branches','Branch','Bills and orders')] if data['branches'] else []),ranking('Cashiers','cashiers','Cashier','Bills'),
        ('Payments',('Paid by','Times',*versus('Received before returns')),[(r['name'],r['count'],*pair(r['total'],r['before_total'])) for r in data['payments']]),
        ('Bills',('Number','Date and time','Where','Branch','Customer','Mobile','Cashier','Paid by','Discount','Delivery charge','Bill amount','Returned','Exchanged','Net sales'),bills),
        ('Items sold',('Number','Date and time','Item','Quantity','Unit','Returned','Price','Amount'),items)]
    return Response(workbook(sheets),media_type=MEDIA,headers={'Content-Disposition':f'attachment; filename="CHINNU_Sales_{dates.span[0]}_to_{dates.span[1]}.xlsx"'})
