"""Cashier daily earnings from original POS sales, separately confirmed after shifts."""
from datetime import date,datetime,time,timedelta,timezone
from decimal import Decimal,ROUND_HALF_UP
import csv
import hashlib
import io
import json
from fastapi import APIRouter,Depends,HTTPException,Query,Response
from pydantic import BaseModel,ConfigDict,Field,model_validator
from sqlalchemy import and_,or_,select,text
from ..core.db import database
from ..models import Branch,Product,Sale,SaleItem,Shift,User,Variant,now
from ..models.commission_models import CashierCommissionDay,CashierCommissionRule
from ..core.security import current_user,require,scope
from ..core.services import audit,get_or_404

IST=timezone(timedelta(hours=5,minutes=30))
BASIS='Original POS sales before returns/refunds. Exchange receipts and online orders are excluded. Refund adjustment policy is not configured.'
router=APIRouter(prefix='/api/v1/cashier-commissions',tags=['Cashier salary'])


def cash(value):return Decimal(value).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
def today():return now().astimezone(IST).date()


def branch_scope(user,branch_id):
    require(user,('admin','manager'))
    if user.role=='manager':
        if user.branch_id is None:raise HTTPException(403,'Your account has no assigned branch.')
        scope(user,branch_id if branch_id is not None else user.branch_id,('admin','manager'))
        return user.branch_id
    return branch_id


class ProductRateIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    product_id:int=Field(gt=0)
    percentage:Decimal=Field(ge=0,le=100,max_digits=5,decimal_places=2)


class RuleIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    cashier_id:int=Field(gt=0)
    effective_date:date
    percentage:Decimal=Field(ge=0,le=100,max_digits=5,decimal_places=2)
    product_ids:list[int]=Field(default_factory=list,max_length=1000)
    product_rates:list[ProductRateIn]=Field(default_factory=list,max_length=1000)
    expected_rule_id:int|None=Field(default=None,ge=0)

    @model_validator(mode='after')
    def valid(self):
        if not 2000<=self.effective_date.year<=2100:raise ValueError('Choose an effective date between 2000 and 2100.')
        if any(p<=0 for p in self.product_ids) or len(set(self.product_ids))!=len(self.product_ids):raise ValueError('Choose each valid product only once.')
        rate_ids=[r.product_id for r in self.product_rates]
        if len(rate_ids)!=len(set(rate_ids)):raise ValueError('Enter only one percentage for each product.')
        if self.product_ids and not set(rate_ids)<=set(self.product_ids):raise ValueError('Product rates must belong to the selected eligible products.')
        return self


class ConfirmIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    cashier_id:int=Field(gt=0)
    branch_id:int=Field(gt=0)
    earning_date:date
    fingerprint:str=Field(pattern='^[a-f0-9]{64}$')
    note:str=Field(default='',max_length=500)


class ConfirmDaysIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    items:list[ConfirmIn]=Field(min_length=1,max_length=2000)
    note:str=Field(default='',max_length=500)

    @model_validator(mode='after')
    def valid(self):
        keys=[(i.cashier_id,i.branch_id,i.earning_date) for i in self.items]
        if len(keys)!=len(set(keys)):raise ValueError('Choose each day only once.')
        return self


class BatchRuleIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    branch_id:int|None=Field(default=None,gt=0)
    effective_date:date
    fingerprint:str=Field(pattern='^[a-f0-9]{64}$')
    product_rates:list[ProductRateIn]=Field(min_length=1,max_length=1000)

    @model_validator(mode='after')
    def valid(self):
        if not 2000<=self.effective_date.year<=2100:raise ValueError('Choose an effective date between 2000 and 2100.')
        ids=[r.product_id for r in self.product_rates]
        if len(ids)!=len(set(ids)):raise ValueError('Enter only one percentage for each product.')
        return self


@router.get('/configuration')
def configuration(branch_id:int|None=Query(default=None,gt=0),user=Depends(current_user),db=Depends(database)):
    branch_id=branch_scope(user,branch_id)
    q=select(User).where(User.role=='cashier')
    if branch_id is not None:q=q.where(User.branch_id==branch_id)
    users=db.scalars(q.order_by(User.name,User.id)).all();ids=[u.id for u in users]
    rules=db.scalars(select(CashierCommissionRule).where(CashierCommissionRule.cashier_id.in_(ids)).order_by(CashierCommissionRule.effective_date.desc(),CashierCommissionRule.id.desc())).all() if ids else []
    product_names={p.id:p.name for p in db.scalars(select(Product).where(Product.id.in_({v['product_id'] for r in rules for v in r.product_rates}))).all()}
    return {'cashiers':[{'id':u.id,'name':u.name,'branch_id':u.branch_id,'active':u.active} for u in users],
        'rules':[{'id':r.id,'cashier_id':r.cashier_id,'effective_date':r.effective_date,'percentage':str(r.percentage),'product_ids':r.product_ids,'product_rates':[{**v,'product_name':product_names.get(v['product_id'],'Unavailable product')} for v in r.product_rates],'created_at':r.created_at} for r in rules],
        'basis':BASIS,'can_configure':user.role=='admin'}


@router.post('/rules',status_code=201)
def create_rule(data:RuleIn,user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    db.execute(text('SELECT pg_advisory_xact_lock(250031)'))
    cashier=get_or_404(db,User,data.cashier_id)
    if cashier.role!='cashier':raise HTTPException(422,'Select a cashier account.')
    baseline=db.scalar(select(CashierCommissionRule).where(CashierCommissionRule.cashier_id==cashier.id,CashierCommissionRule.effective_date<=data.effective_date).order_by(CashierCommissionRule.effective_date.desc(),CashierCommissionRule.id.desc()).limit(1))
    if data.expected_rule_id is not None and data.expected_rule_id!=(baseline.id if baseline else 0):
        raise HTTPException(409,'Commission settings changed while you were editing. Reload current rates and review them before saving.')
    requested=set(data.product_ids)|{r.product_id for r in data.product_rates}
    found=set(db.scalars(select(Product.id).where(Product.id.in_(requested))).all()) if requested else set()
    if found!=requested:raise HTTPException(422,'One or more selected products no longer exist.')
    values=data.model_dump(exclude={'expected_rule_id'});values['product_rates']=data.model_dump(mode='json')['product_rates']
    rule=CashierCommissionRule(**values,created_by=user.id);db.add(rule);db.flush()
    audit(db,user,'cashier_commission.rule_created',rule.id,cashier_id=cashier.id,effective_date=str(rule.effective_date),percentage=str(rule.percentage),product_ids=rule.product_ids,product_rates=rule.product_rates)
    return {'id':rule.id}


@router.get('/rules/draft')
def rule_draft(cashier_id:int=Query(gt=0),effective_date:date=Query(),user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    cashier=get_or_404(db,User,cashier_id)
    if cashier.role!='cashier':raise HTTPException(422,'Select a cashier account.')
    if not 2000<=effective_date.year<=2100:raise HTTPException(422,'Choose an effective date between 2000 and 2100.')
    rule=db.scalar(select(CashierCommissionRule).where(CashierCommissionRule.cashier_id==cashier_id,CashierCommissionRule.effective_date<=effective_date).order_by(CashierCommissionRule.effective_date.desc(),CashierCommissionRule.id.desc()).limit(1))
    overrides={r['product_id']:Decimal(r['percentage']) for r in rule.product_rates} if rule else {}
    products=db.scalars(select(Product).order_by(Product.category,Product.name,Product.id)).all()
    groups={};rows=[]
    for product in products:
        selected=rule is not None and (not rule.product_ids or product.id in rule.product_ids)
        percentage=str(overrides.get(product.id,rule.percentage)) if selected else ''
        rows.append({'product_id':product.id,'name':product.name,'category':product.category,'active':product.active,'selected':selected,'percentage':percentage})
        groups[product.category]=groups.get(product.category,0)+1
    return {'cashier_id':cashier_id,'effective_date':effective_date,'expected_rule_id':rule.id if rule else 0,
        'rows':rows,'groups':[{'name':name,'count':count} for name,count in groups.items()]}


def batch_context(db,effective_date,branch_id):
    if not 2000<=effective_date.year<=2100:raise HTTPException(422,'Choose an effective date between 2000 and 2100.')
    query=select(User).where(User.role=='cashier',User.active==True)
    if branch_id is not None:
        get_or_404(db,Branch,branch_id);query=query.where(User.branch_id==branch_id)
    cashiers=db.scalars(query.order_by(User.id)).all()
    if not cashiers:raise HTTPException(422,'No active cashiers match the selected branch filter.')
    rules=db.scalars(select(CashierCommissionRule).where(CashierCommissionRule.cashier_id.in_([c.id for c in cashiers]),CashierCommissionRule.effective_date<=effective_date).order_by(CashierCommissionRule.effective_date,CashierCommissionRule.id)).all()
    latest={r.cashier_id:r for r in rules}
    payload={'branch_id':branch_id,'effective_date':str(effective_date),'targets':[{'id':c.id,'branch_id':c.branch_id,'rule_id':latest[c.id].id if c.id in latest else 0} for c in cashiers]}
    fingerprint=hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
    return cashiers,latest,fingerprint


@router.get('/rules/batch-draft')
def batch_draft(effective_date:date,branch_id:int|None=Query(default=None,gt=0),user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    cashiers,latest,fingerprint=batch_context(db,effective_date,branch_id)
    policies={c.id:(set(latest[c.id].product_ids),{r['product_id']:Decimal(r['percentage']) for r in latest[c.id].product_rates},latest[c.id].percentage) if c.id in latest else None for c in cashiers}
    rows=[];groups={}
    for product in db.scalars(select(Product).order_by(Product.category,Product.name,Product.id)).all():
        values=set()
        for policy in policies.values():
            values.add(policy[1].get(product.id,policy[2]) if policy and (not policy[0] or product.id in policy[0]) else None)
        common=next(iter(values)) if len(values)==1 else None
        rows.append({'product_id':product.id,'name':product.name,'category':product.category,'active':product.active,'selected':False,'percentage':str(common) if common is not None else '', 'mixed':len(values)>1})
        groups[product.category]=groups.get(product.category,0)+1
    return {'cashier_id':'all','branch_id':branch_id,'effective_date':effective_date,'target_count':len(cashiers),'fingerprint':fingerprint,
        'rows':rows,'groups':[{'name':name,'count':count} for name,count in groups.items()]}


@router.post('/rules/batch',status_code=201)
def create_batch(data:BatchRuleIn,user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    db.execute(text('SELECT pg_advisory_xact_lock(250031)'))
    cashiers,latest,fingerprint=batch_context(db,data.effective_date,data.branch_id)
    if fingerprint!=data.fingerprint:raise HTTPException(409,'Cashiers or commission settings changed. Reload the all-cashiers preview before saving.')
    requested={r.product_id for r in data.product_rates}
    if set(db.scalars(select(Product.id).where(Product.id.in_(requested))).all())!=requested:
        raise HTTPException(422,'One or more selected products no longer exist.')
    changes={r.product_id:str(r.percentage) for r in data.product_rates}
    saved=[]
    for cashier in cashiers:
        previous=latest.get(cashier.id)
        # Only chosen product percentages are changed. Preserve all other rates,
        # including an existing all-products default and future product eligibility.
        eligible=sorted(set(previous.product_ids)|requested) if previous and previous.product_ids else ([] if previous else sorted(requested))
        rates={r['product_id']:r['percentage'] for r in previous.product_rates} if previous else {}
        rates.update(changes)
        try:
            body=RuleIn(cashier_id=cashier.id,effective_date=data.effective_date,percentage=previous.percentage if previous else 0,
                product_ids=eligible,product_rates=[{'product_id':pid,'percentage':pct} for pid,pct in sorted(rates.items())],expected_rule_id=previous.id if previous else 0)
        except ValueError:
            raise HTTPException(422,'Combined product settings exceed the supported limits for a cashier. No rates were changed.')
        saved.append(create_rule(body,user,db)['id'])
    audit(db,user,'cashier_commission.batch_created',str(data.effective_date),branch_id=data.branch_id,cashier_ids=[c.id for c in cashiers],product_rates=changes)
    return {'cashiers_updated':len(saved),'rule_ids':saved}


MAX_DAYS=31


def day_data(db,day,branch_id=None):return period_data(db,day,day,branch_id)[day]


def period_data(db,first,last,branch_id=None):
    """Earnings for each day from first through last. Everything is loaded once, then split by India-time day."""
    if first.year<2000 or last>today():raise HTTPException(422,'Choose a date from 2000 through today.')
    if last<first or (last-first).days>=MAX_DAYS:raise HTTPException(422,f'Choose a period of 1 to {MAX_DAYS} days.')
    def bounds(day):
        begin=datetime.combine(day,time.min,IST).astimezone(timezone.utc)
        return begin,begin+timedelta(days=1)
    start,end=bounds(first)[0],bounds(last)[1]
    sq=select(Sale).where(Sale.created_at>=start,Sale.created_at<end)
    aq=select(CashierCommissionDay).where(CashierCommissionDay.earning_date>=first,CashierCommissionDay.earning_date<=last)
    hq=select(Shift).where(Shift.opened_at<end,or_(Shift.closed_at.is_(None),Shift.closed_at>start))
    if branch_id is not None:
        sq=sq.where(Sale.branch_id==branch_id);aq=aq.where(CashierCommissionDay.branch_id==branch_id);hq=hq.where(Shift.branch_id==branch_id)
    sales=db.scalars(sq.order_by(Sale.id)).all();shifts=db.scalars(hq.order_by(Shift.id)).all();approved=db.scalars(aq).all()
    users={u.id:u for u in db.scalars(select(User)).all()}
    branches={b.id:b.name for b in db.scalars(select(Branch)).all()}
    # Former cashiers remain visible if they have rate history or confirmed earnings.
    rate_cashiers=set(db.scalars(select(CashierCommissionRule.cashier_id).distinct()).all())
    cashier_ids={u.id for u in users.values() if u.role=='cashier'}|rate_cashiers
    # Joined by date rather than by a list of bills, which could be too long for one query.
    iq=select(SaleItem.id,SaleItem.sale_id,SaleItem.name,SaleItem.line_total,Variant.product_id).join(Variant,Variant.id==SaleItem.variant_id).join(Sale,Sale.id==SaleItem.sale_id).where(Sale.created_at>=start,Sale.created_at<end)
    if branch_id is not None:iq=iq.where(Sale.branch_id==branch_id)
    by_sale={}
    for item in db.execute(iq.order_by(SaleItem.id)):by_sale.setdefault(item.sale_id,[]).append((item,item.product_id))
    rates=db.scalars(select(CashierCommissionRule).where(CashierCommissionRule.effective_date<=last).order_by(CashierCommissionRule.effective_date,CashierCommissionRule.id)).all()
    all_shift_ids={s.shift_id for s in sales}
    linked={s.id:s for s in db.scalars(select(Shift).where(Shift.id.in_(all_shift_ids))).all()} if all_shift_ids else {}
    by_day={}
    for sale in sales:by_day.setdefault(sale.created_at.astimezone(IST).date(),[]).append(sale)
    result={}
    for day in (first+timedelta(days=n) for n in range((last-first).days+1)):
        begin,finish=bounds(day)
        saved={(a.cashier_id,a.branch_id):a for a in approved if a.earning_date==day}
        known=cashier_ids|{uid for uid,_ in saved}
        groups={}
        def group(uid,bid):return groups.setdefault((uid,bid),{'sales':[],'shifts':[]})
        for sale in by_day.get(day,[]):
            if sale.actor_id in known:group(sale.actor_id,sale.branch_id)['sales'].append(sale)
        for shift in shifts:
            if shift.actor_id in known and shift.opened_at<finish and (shift.closed_at is None or shift.closed_at>begin):
                group(shift.actor_id,shift.branch_id)['shifts'].append(shift)
        for key in saved:group(*key)
        applicable={r.cashier_id:r for r in rates if r.effective_date<=day}
        result[day]=day_rows(day,groups,saved,applicable,by_sale,linked,users,branches)
    return result


def day_rows(day,groups,saved,applicable,by_sale,linked,users,branches):
    output=[]
    for (uid,bid),g in sorted(groups.items()):
        if (uid,bid) in saved:
            record=saved[(uid,bid)]
            output.append({**record.snapshot,'status':'confirmed','approval_id':record.id,'approved_by':users[record.approved_by].name,'approved_at':record.approved_at,'approval_note':record.note})
            continue
        rule=applicable.get(uid);gross=Decimal(0);eligible=Decimal(0);commission=Decimal(0);details=[];missing_rate=0
        overrides={v['product_id']:Decimal(v['percentage']) for v in rule.product_rates} if rule else {}
        blockers=[]
        all_shifts={s.id:s for s in g['shifts']}
        for sale in g['sales']:
            shift=linked.get(sale.shift_id)
            if shift is None or shift.actor_id!=uid or shift.branch_id!=bid:blockers.append('A sale has an inconsistent cashier shift.')
            else:all_shifts[shift.id]=shift
            sale_items=by_sale.get(sale.id,[])
            if not sale_items or cash(sum((item.line_total for item,_ in sale_items),Decimal(0)))!=cash(sale.total):
                blockers.append('A receipt does not reconcile with its item totals. Resolve it before confirming earnings.')
            for item,pid in sale_items:
                amount=cash(item.line_total);gross+=amount
                qualifies=rule is not None and (not rule.product_ids or pid in rule.product_ids)
                rate=overrides.get(pid,rule.percentage) if qualifies else Decimal(0)
                earned=cash(amount*rate/Decimal(100));commission+=earned
                if qualifies:eligible+=amount
                if rule is None:missing_rate+=1
                details.append({'sale_item_id':item.id,'receipt':f'POS-{sale.id:06d}','product_id':pid,'name':item.name,'sales':str(amount),'eligible':qualifies,'percentage':str(rate),'commission':str(earned),'rule_id':rule.id if rule else None})
        attendance=bool(all_shifts) and all(s.closure_status=='approved' and s.closed_at is not None and s.approved_by is not None and s.approved_at is not None for s in all_shifts.values())
        if not attendance:blockers.append('Close and approve every shift for this day.')
        if missing_rate:blockers.append('Set a commission rate that starts on or before this day.')
        if day>=today():blockers.append('This day can be confirmed after it ends.')
        payload={'cashier_id':uid,'cashier_name':users[uid].name,'branch_id':bid,'branch_name':branches.get(bid,''),'earning_date':str(day),
            'gross_sales':str(cash(gross)),'eligible_sales':str(cash(eligible)),'commission':str(cash(commission)),
            'attendance_confirmed':attendance,'shift_count':len(all_shifts),'sales_count':len(g['sales']),
            'rule_id':rule.id if rule else None,'percentage':str(rule.percentage) if rule else None,
            'rate_mode':'per_product' if rule and rule.product_rates else 'uniform',
            'basis':BASIS,'lines':details,'can_confirm':not blockers,'blockers':list(dict.fromkeys(blockers)),
            'shifts':[{'id':s.id,'status':s.closure_status,'closed_at':s.closed_at.isoformat() if s.closed_at else None,'approved_by':s.approved_by,'approved_at':s.approved_at.isoformat() if s.approved_at else None} for s in sorted(all_shifts.values(),key=lambda s:s.id)]}
        payload['fingerprint']=hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
        output.append({**payload,'status':'pending','approved_by':None,'approved_at':None})
    return output


@router.get('/days')
def daily_earnings(day:date,branch_id:int|None=Query(default=None,gt=0),user=Depends(current_user),db=Depends(database)):
    branch_id=branch_scope(user,branch_id)
    rows=day_data(db,day,branch_id)
    return {'day':day,'timezone':'Asia/Kolkata','basis':BASIS,'rows':rows,
        'total_commission':str(cash(sum((Decimal(r['commission']) for r in rows),Decimal(0))))}


@router.get('/summary')
def period_summary(start:date,end:date,branch_id:int|None=Query(default=None,gt=0),user=Depends(current_user),db=Depends(database)):
    """One entry per cashier and branch, with a short record of each day. Bill lines stay in /days."""
    branch_id=branch_scope(user,branch_id)
    people={}
    for day,rows in period_data(db,start,end,branch_id).items():
        for row in rows:
            person=people.setdefault((row['cashier_id'],row['branch_id']),{**{k:row[k] for k in ('cashier_id','cashier_name','branch_id','branch_name')},'days':[]})
            person['days'].append({**{k:row[k] for k in ('earning_date','gross_sales','eligible_sales','commission','sales_count','shift_count','status','fingerprint')},
                'can_confirm':row['status']=='pending' and row['can_confirm'] and row['cashier_id']!=user.id,
                'needs_rate':row['status']=='pending' and row['rule_id'] is None and row['sales_count']>0,
                'blockers':row['blockers'] if row['status']=='pending' else [],
                'approved_by':row['approved_by'],'approved_at':row['approved_at'],'approval_note':row.get('approval_note','')})
    def total(days,field):return sum((Decimal(d[field]) for d in days),Decimal(0))
    def totals(days):
        confirmed=[d for d in days if d['status']=='confirmed']
        return {'commission':str(cash(total(days,'commission'))),'confirmed':str(cash(total(confirmed,'commission'))),
            'pending':str(cash(total(days,'commission')-total(confirmed,'commission'))),'gross_sales':str(cash(total(days,'gross_sales'))),'sales_count':sum(d['sales_count'] for d in days),
            'ready_days':sum(d['can_confirm'] for d in days),'confirmed_days':len(confirmed)}
    rows=[{**p,**totals(p['days'])} for p in sorted(people.values(),key=lambda p:(p['cashier_name'].lower(),p['cashier_id'],p['branch_name']))]
    return {'start':start,'end':end,'timezone':'Asia/Kolkata','basis':BASIS,'rows':rows,'totals':totals([d for p in rows for d in p['days']])}


@router.get('/summary.csv')
def period_export(start:date,end:date,branch_id:int|None=Query(default=None,gt=0),user=Depends(current_user),db=Depends(database)):
    report=period_summary(start,end,branch_id,user,db)
    # Spreadsheets run cells that start with these characters as formulas.
    def safe(value):return "'"+value if value[:1] in '=+-@\t\r' else value
    out=io.StringIO();writer=csv.writer(out)
    writer.writerow(['cashier','branch','date','bills','sales_before_returns','eligible_sales','commission','status','confirmed_by'])
    for person in report['rows']:
        for d in person['days']:
            writer.writerow([safe(person['cashier_name']),safe(person['branch_name']),d['earning_date'],d['sales_count'],d['gross_sales'],d['eligible_sales'],d['commission'],d['status'],safe(d['approved_by'] or '')])
    # The byte-order mark makes Excel read names in Indian languages correctly.
    return Response('\ufeff'+out.getvalue(),media_type='text/csv; charset=utf-8',headers={'Content-Disposition':f'attachment; filename="cashier-salary-{start}-to-{end}.csv"'})


def confirm_all(db,user,items,note):
    """Confirm every item or none: any error rolls the whole request back."""
    for item in items:
        branch_scope(user,item.branch_id)
        if user.id==item.cashier_id:raise HTTPException(403,'A different administrator or manager must confirm these earnings.')
    db.execute(text('SELECT pg_advisory_xact_lock(250031)'))
    dates=[i.earning_date for i in items]
    existing={(d.cashier_id,d.branch_id,d.earning_date):d for d in db.scalars(select(CashierCommissionDay).where(CashierCommissionDay.earning_date.in_(dates))).all()}
    fresh=[i for i in items if (i.cashier_id,i.branch_id,i.earning_date) not in existing]
    branches={i.branch_id for i in fresh}
    current=period_data(db,min(i.earning_date for i in fresh),max(i.earning_date for i in fresh),next(iter(branches)) if len(branches)==1 else None) if fresh else {}
    label=(lambda i:f'{i.earning_date:%d %b %Y}: ') if len(items)>1 else (lambda i:'')
    results=[]
    for item in items:
        record=existing.get((item.cashier_id,item.branch_id,item.earning_date))
        if record:
            if record.fingerprint!=item.fingerprint:raise HTTPException(409,label(item)+'This day has already been confirmed. Refresh to view its saved earnings.')
            results.append({'id':record.id,'already_confirmed':True});continue
        candidate=next((r for r in current[item.earning_date] if r['cashier_id']==item.cashier_id and r['branch_id']==item.branch_id),None)
        if not candidate:raise HTTPException(404,label(item)+'No cashier activity exists for this branch and date.')
        if not candidate['can_confirm']:raise HTTPException(422,label(item)+' '.join(candidate['blockers']))
        if candidate['fingerprint']!=item.fingerprint:raise HTTPException(409,label(item)+'Earnings or shift approvals changed. Refresh and review the updated calculation.')
        record=CashierCommissionDay(cashier_id=item.cashier_id,branch_id=item.branch_id,earning_date=item.earning_date,
            gross_sales=Decimal(candidate['gross_sales']),eligible_sales=Decimal(candidate['eligible_sales']),commission=Decimal(candidate['commission']),
            fingerprint=candidate['fingerprint'],snapshot=candidate,approved_by=user.id,note=note)
        db.add(record);db.flush();audit(db,user,'cashier_commission.confirmed',record.id,cashier_id=item.cashier_id,branch_id=item.branch_id,earning_date=str(item.earning_date),commission=candidate['commission'])
        results.append({'id':record.id,'already_confirmed':False})
    return results


@router.post('/confirm')
def confirm_day(data:ConfirmIn,user=Depends(current_user),db=Depends(database)):
    return confirm_all(db,user,[data],data.note)[0]


@router.post('/confirm-days')
def confirm_days(data:ConfirmDaysIn,user=Depends(current_user),db=Depends(database)):
    results=confirm_all(db,user,data.items,data.note)
    return {'confirmed':sum(not r['already_confirmed'] for r in results),'already_confirmed':sum(r['already_confirmed'] for r in results)}
