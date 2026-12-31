"""Money spent on running the shops: rent, power, fuel, wages and so on.

Goods bought for sale are not expenses; they belong to purchases. Cash taken from a
cashier's till lowers what that shift must hand over, so it is tied to the shift and
fixed once the shift is submitted. Nothing is deleted: a removed expense keeps its reason.
"""
import re
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import func, or_, select

from ..core.db import database
from ..models import Branch, Expense, ExpenseBill, ReturnExchange, Sale, SalePayment, Shift, User, now
from ..core.pagination import PageQuery
from ..core.security import current_user, require, scope
from ..core.services import audit, get_or_404, idempotent

router=APIRouter(prefix='/api/v1/expenses',tags=['Expenses'])
IST=timezone(timedelta(hours=5,minutes=30))
ZERO=Decimal(0)
MAX_BYTES=5_000_000
KINDS=('Rent','Electricity','Wages','Transport & fuel','Loading & unloading','Packing material','Repairs','Phone & internet','Tea & food','Cleaning','Tax & fees','Advertising')
Text=lambda most,least=0:Annotated[str,StringConstraints(strip_whitespace=True,min_length=least,max_length=most)]


class ExpenseIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    branch_id:int=Field(gt=0)
    category:Text(40,2)
    amount:Decimal=Field(gt=0,le=10000000,max_digits=12,decimal_places=2)
    spent_on:date
    paid_to:Text(120)=''
    note:Text(500)=''
    method:Literal['cash','upi','card','bank']
    shift_id:int|None=Field(default=None,gt=0)

    @field_validator('category','paid_to','note',mode='before')
    @classmethod
    def printable(cls,value):
        return re.sub(r'\s+',' ',re.sub(r'[\x00-\x1f\x7f\ufffe\uffff]',' ',value)) if isinstance(value,str) else value

    @model_validator(mode='after')
    def sensible(self):
        self.amount=self.amount.quantize(Decimal('.01'))
        if self.spent_on>today():raise ValueError('The date cannot be in the future.')
        if self.spent_on.year<2000:raise ValueError('Check the year of the date.')
        if self.shift_id and self.method!='cash':raise ValueError('Only cash can come from a till.')
        return self


class RemoveIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    reason:Text(300,3)


def today():return datetime.now(IST).date()

def till_expenses(db,shift_id):
    return db.scalar(select(func.coalesce(func.sum(Expense.amount),0)).where(Expense.shift_id==shift_id,Expense.removed_at==None))

def shift_totals(db,shift):
    """Money a shift should hold beside its opening cash, by payment method."""
    totals={method:db.scalar(select(func.coalesce(func.sum(SalePayment.amount),0)).join(Sale,Sale.id==SalePayment.sale_id).where(Sale.shift_id==shift.id,SalePayment.method==method))
        +db.scalar(select(func.coalesce(func.sum(ReturnExchange.amount_due-ReturnExchange.refund_due),0)).where(ReturnExchange.shift_id==shift.id,ReturnExchange.settlement_method==method)) for method in ('cash','card','upi')}
    totals['cash']-=till_expenses(db,shift.id)
    return totals


def staff(user=Depends(current_user)):
    require(user,('admin','manager'));return user

def reach(user,branch_id):
    """The one branch to look at, or None when an administrator looks at all."""
    if user.role!='admin':
        if branch_id and branch_id!=user.branch_id:raise HTTPException(403,'This branch is outside your assigned access.')
        return user.branch_id
    return branch_id

def between(start,end):
    if start>end:raise HTTPException(422,'The start date must not be after the end date.')
    if start.year<2000 or (end-start).days>365:raise HTTPException(422,'Choose a period of up to one year.')

def kept(statement,branch,start,end):
    statement=statement.where(Expense.removed_at==None,Expense.spent_on>=start,Expense.spent_on<=end)
    return statement.where(Expense.branch_id==branch) if branch else statement

def load(db,user,ident,lock=False):
    item=get_or_404(db,Expense,ident,lock);scope(user,item.branch_id,('admin','manager'));return item

def view(db,item):
    till=db.get(Shift,item.shift_id) if item.shift_id else None
    name=lambda ident:db.get(User,ident).name if ident else None
    return {'id':item.id,'branch_id':item.branch_id,'branch_name':db.get(Branch,item.branch_id).name,'category':item.category,'amount':str(item.amount),'spent_on':item.spent_on.isoformat(),
        'paid_to':item.paid_to,'note':item.note,'method':item.method,'shift_id':item.shift_id,'till':name(till.actor_id) if till else None,'till_closed':bool(till and till.closed_at),
        'bill':db.scalar(select(ExpenseBill.name).where(ExpenseBill.expense_id==item.id)),'added_by':name(item.created_by),'created_at':item.created_at.isoformat(),
        'removed_at':item.removed_at.isoformat() if item.removed_at else None,'removed_by':name(item.removed_by),'remove_reason':item.remove_reason}


def known_kind(db,name):
    """Types differing only in capitals are one type."""
    same=next((k for k in KINDS if k.lower()==name.lower()),None)
    return same or db.scalar(select(Expense.category).where(func.lower(Expense.category)==name.lower()).order_by(Expense.id).limit(1)) or name

def use_till(db,data,held=ZERO):
    """Locks the shift, so its closing count and this expense cannot pass each other."""
    shift=db.scalar(select(Shift).where(Shift.id==data.shift_id).with_for_update().execution_options(populate_existing=True))
    if not shift or shift.branch_id!=data.branch_id:raise HTTPException(422,'Choose an open till of this branch.')
    if shift.closed_at:raise HTTPException(409,'This till was already closed. Choose another way of payment.')
    if data.spent_on<shift.opened_at.astimezone(IST).date():raise HTTPException(422,'This till was opened after that date. Correct the date or choose another way of payment.')
    left=shift.opening_cash+shift_totals(db,shift)['cash']+held
    if data.amount>left:raise HTTPException(409,f'The till should hold only ₹{max(left,ZERO):,.2f}. Enter a smaller amount or choose another way of payment.')

def open_branch(db,user,branch_id):
    scope(user,branch_id,('admin','manager'))
    if not get_or_404(db,Branch,branch_id).active:raise HTTPException(409,'This branch is inactive.')


@router.get('')
def listing(start:date,end:date,branch_id:int|None=None,category:str=Query(default='',max_length=40),search:str=Query(default='',max_length=120),removed:bool=False,
        user=Depends(staff),db=Depends(database),paging:PageQuery=Depends(PageQuery)):
    branch=reach(user,branch_id);between(start,end)
    if removed:
        q=select(Expense).where(Expense.removed_at!=None,Expense.spent_on>=start,Expense.spent_on<=end)
        if branch:q=q.where(Expense.branch_id==branch)
    else:q=kept(select(Expense),branch,start,end)
    if category:q=q.where(Expense.category==category)
    if search.strip():
        like='%'+re.sub(r'([\\%_])',r'\\\1',search.strip())+'%'
        q=q.where(or_(*(column.ilike(like,escape='\\') for column in (Expense.category,Expense.paid_to,Expense.note))))
    return paging.result([view(db,x) for x in db.scalars(paging.query(db,q.order_by(Expense.spent_on.desc(),Expense.id.desc()),200)).all()])


@router.get('/summary')
def summary(start:date,end:date,branch_id:int|None=None,user=Depends(staff),db=Depends(database)):
    branch=reach(user,branch_id);between(start,end);days=(end-start).days+1
    def grouped(column):return db.execute(kept(select(column,func.sum(Expense.amount),func.count()),branch,start,end).group_by(column).order_by(func.sum(Expense.amount).desc(),column)).all()
    def total(a,b):return db.scalar(kept(select(func.coalesce(func.sum(Expense.amount),0)),branch,a,b))
    daily={day:value for day,value,_ in grouped(Expense.spent_on)};names=dict(db.execute(select(Branch.id,Branch.name)).all())
    return {'total':str(total(start,end)),'previous':str(total(start-timedelta(days=days),start-timedelta(days=1))),'count':sum(x[2] for x in grouped(Expense.category)),
        'kinds':[{'name':name,'total':str(value),'count':count} for name,value,count in grouped(Expense.category)],
        'methods':[{'name':name,'total':str(value),'count':count} for name,value,count in grouped(Expense.method)],
        'branches':[] if branch else [{'id':ident,'name':names[ident],'total':str(value)} for ident,value,_ in grouped(Expense.branch_id)],
        'trend':[{'day':(start+timedelta(days=i)).isoformat(),'total':str(daily.get(start+timedelta(days=i),ZERO))} for i in range(days)]}


@router.get('/options')
def options(branch_id:int,user=Depends(staff),db=Depends(database)):
    """What the form offers: types used so far, people paid before, and tills that are open now."""
    scope(user,branch_id,('admin','manager'))
    used=[x for x in db.scalars(select(Expense.category).where(Expense.removed_at==None).group_by(Expense.category).order_by(func.count().desc(),Expense.category)) if x not in KINDS]
    paid=db.execute(select(Expense.paid_to,func.max(Expense.id)).where(Expense.branch_id==branch_id,Expense.paid_to!='',Expense.removed_at==None).group_by(Expense.paid_to).order_by(func.max(Expense.id).desc()).limit(100)).all()
    tills=[{'id':s.id,'cashier':name,'cash':str(s.opening_cash+shift_totals(db,s)['cash'])} for s,name in db.execute(select(Shift,User.name).join(User,User.id==Shift.actor_id).where(Shift.branch_id==branch_id,Shift.closed_at==None).order_by(User.name))]
    return {'kinds':[*KINDS,*used],'paid_to':[x[0] for x in paid],'tills':tills}


@router.get('/export')
def export(start:date,end:date,branch_id:int|None=None,user=Depends(staff),db=Depends(database)):
    from ..inventory.stock_import import workbook
    branch=reach(user,branch_id);between(start,end)
    names=dict(db.execute(select(Branch.id,Branch.name)).all());people=dict(db.execute(select(User.id,User.name)).all())
    rows=[(x.spent_on.isoformat(),names[x.branch_id],x.category,x.paid_to,x.note,'Cash from till' if x.shift_id else {'cash':'Cash','upi':'UPI','card':'Card','bank':'Bank transfer'}[x.method],str(x.amount),people.get(x.created_by,'')) for x in db.scalars(kept(select(Expense),branch,start,end).order_by(Expense.spent_on,Expense.id))]
    return Response(workbook(rows,('date','branch','type','paid_to','note','paid_by','amount','added_by'),'Expenses',(6,)),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={'Content-Disposition':f'attachment; filename="CHINNU_Expenses_{start}_to_{end}.xlsx"'})


@router.post('',status_code=201)
def add(data:ExpenseIn,user=Depends(staff),db=Depends(database),idempotency_key:str|None=Header(default=None)):
    open_branch(db,user,data.branch_id)
    def perform():
        if data.shift_id:use_till(db,data)
        item=Expense(**{**data.model_dump(),'category':known_kind(db,data.category)},created_by=user.id);db.add(item);db.flush()
        audit(db,user,'expense.add',item.id,category=item.category,amount=str(item.amount),branch_id=item.branch_id,method=item.method,shift_id=item.shift_id)
        return view(db,item)
    return idempotent(db,user,'expense.add',idempotency_key,data.model_dump(mode='json'),perform)


@router.put('/{ident}')
def change(ident:int,data:ExpenseIn,user=Depends(staff),db=Depends(database)):
    item=load(db,user,ident,True)
    if item.removed_at:raise HTTPException(409,'This expense was removed.')
    if data.branch_id!=item.branch_id:open_branch(db,user,data.branch_id)
    fields=('branch_id','amount','method','shift_id','spent_on')
    money_changed=any(getattr(item,f)!=getattr(data,f) for f in fields)
    if item.shift_id and money_changed:
        old=get_or_404(db,Shift,item.shift_id,True)
        if old.closed_at:raise HTTPException(409,'The till this came from is already closed, so only the type, name and note can change.')
    if data.shift_id and money_changed:use_till(db,data,item.amount if data.shift_id==item.shift_id else ZERO)
    before={f:str(getattr(item,f)) for f in ('category',*fields,'paid_to','note')}
    for field,value in data.model_dump().items():setattr(item,field,value)
    item.category=known_kind(db,data.category);after={f:str(getattr(item,f)) for f in before}
    changed={f:[before[f],after[f]] for f in before if before[f]!=after[f]}
    db.flush()
    if changed:audit(db,user,'expense.change',item.id,**changed)
    return view(db,item)


@router.post('/{ident}/remove')
def remove(ident:int,data:RemoveIn,user=Depends(staff),db=Depends(database)):
    item=load(db,user,ident,True)
    if item.removed_at:raise HTTPException(409,'This expense was already removed.')
    if item.shift_id and get_or_404(db,Shift,item.shift_id,True).closed_at:raise HTTPException(409,'The till this came from is already closed, so it cannot be removed.')
    item.removed_at=now();item.removed_by=user.id;item.remove_reason=data.reason
    audit(db,user,'expense.remove',item.id,category=item.category,amount=str(item.amount),reason=data.reason)
    return {'ok':True}


@router.put('/{ident}/bill')
async def attach(ident:int,request:Request,filename:str=Query(default='bill',max_length=300),user=Depends(staff),db=Depends(database)):
    from ..purchasing.purchase_invoices import kind_of
    payload=bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload)>MAX_BYTES:raise HTTPException(422,'The bill must be 5 MB or smaller.')
    payload=bytes(payload)
    if kind_of(payload)[0]=='file':raise HTTPException(422,'Choose a photo (JPG, PNG or WebP) or a PDF.')
    def store():
        item=load(db,user,ident,True)
        if item.removed_at:raise HTTPException(409,'This expense was removed.')
        name=re.sub(r'[\x00-\x1f]','',filename.replace('\\','/').split('/')[-1]).strip()[:200] or 'bill'
        bill=db.get(ExpenseBill,ident)
        if bill:bill.name=name;bill.content=payload
        else:db.add(ExpenseBill(expense_id=ident,name=name,content=payload))
        audit(db,user,'expense.bill',ident,file=name);return {'bill':name}
    return await run_in_threadpool(store)


@router.get('/{ident}/bill')
def bill(ident:int,user=Depends(staff),db=Depends(database)):
    from ..purchasing.purchase_invoices import kind_of
    load(db,user,ident);stored=db.get(ExpenseBill,ident)
    if not stored:raise HTTPException(404,'This expense has no bill.')
    kind,media=kind_of(stored.content)
    return Response(stored.content,media_type=media,headers={'Content-Disposition':f"{'attachment' if kind=='file' else 'inline'}; filename*=UTF-8''{quote(stored.name,safe='')}",'X-Content-Type-Options':'nosniff'})
