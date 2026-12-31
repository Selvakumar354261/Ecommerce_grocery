from datetime import date,datetime,timedelta,timezone
from decimal import Decimal
from sqlalchemy import func,select
from fastapi.testclient import TestClient
from app.main import app
from app.core.db import SessionLocal
from app.models import User,Sale,SaleItem,Shift,Variant
from app.models.commission_models import CashierCommissionDay
from app.sales.commissions import IST,today
from conftest import login

DAY=date(2026,11,2)


def make_sale(day=DAY,amount='1000',variant_id=1,approved=True,cashier_id=None,branch=1,at=None,shift_id=None):
    with SessionLocal.begin() as db:
        cashier=db.get(User,cashier_id) if cashier_id else db.scalar(select(User).where(User.role=='cashier'))
        manager=db.scalar(select(User).where(User.role=='manager'))
        begin=datetime.combine(day,datetime.min.time(),IST)
        if shift_id is None:
            shift=Shift(actor_id=cashier.id,branch_id=branch,opening_cash=0,opened_at=begin,closed_at=begin+timedelta(hours=23),closure_status='approved' if approved else 'pending',approved_by=manager.id if approved else None,approved_at=begin+timedelta(hours=23) if approved else None)
            db.add(shift);db.flush();shift_id=shift.id
        v=db.get(Variant,variant_id)
        sale=Sale(branch_id=branch,actor_id=cashier.id,shift_id=shift_id,total=Decimal(amount),refunded=0,payment_method='cash',customer_name='TEST',customer_mobile='9876543210',customer_code='CUS-TEST',created_at=at or begin+timedelta(hours=12))
        db.add(sale);db.flush()
        db.add(SaleItem(sale_id=sale.id,variant_id=v.id,name=v.label,unit=v.unit,quantity=1,returned=0,price=Decimal(amount),line_total=Decimal(amount)))
        return cashier.id,sale.id,shift_id,v.product_id


def rule(client,cashier,percentage='5',products=None,day=DAY):
    response=client.post('/api/v1/cashier-commissions/rules',json={'cashier_id':cashier,'effective_date':str(day),'percentage':percentage,'product_ids':products or []})
    assert response.status_code==201,response.text
    return response.json()


def report(client,day=DAY,branch=None):
    response=client.get('/api/v1/cashier-commissions/days',params={'day':str(day),**({'branch_id':branch} if branch else {})})
    assert response.status_code==200,response.text
    return response.json()['rows']


def confirm(client,row):
    return client.post('/api/v1/cashier-commissions/confirm',json={k:row[k] for k in ('cashier_id','branch_id','fingerprint','earning_date')})


def test_individual_cashier_product_eligibility_and_rounding():
    admin=login('admin@gmail.com');uid,_,_,pid=make_sale(amount='1000')
    make_sale(amount='200',variant_id=4,cashier_id=uid)
    with SessionLocal.begin() as db:
        other=User(name='SECOND CASHIER',email='second@example.test',role='cashier',branch_id=1);db.add(other);db.flush();other_id=other.id
    make_sale(amount='500',cashier_id=other_id)
    rule(admin,uid,products=[pid]);rule(admin,other_id,'10')
    rows=report(admin);first=next(r for r in rows if r['cashier_id']==uid);second=next(r for r in rows if r['cashier_id']==other_id)
    assert Decimal(first['gross_sales'])==1200 and Decimal(first['eligible_sales'])==1000
    assert Decimal(first['commission'])==50 and Decimal(second['commission'])==50
    assert first['attendance_confirmed'] and first['can_confirm']
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(CashierCommissionDay))==0
    # No sharing of one cashier's sales with another cashier.
    assert first['sales_count']==2 and second['sales_count']==1


def test_shift_gate_stale_quote_and_immutable_idempotent_confirmation():
    admin=login('admin@gmail.com');manager=login('manager@gmail.com');uid,sale_id,shift_id,_=make_sale(approved=False)
    unconfigured=report(manager)[0];assert not unconfigured['can_confirm']
    rule(admin,uid)
    pending=report(manager)[0];assert confirm(manager,pending).status_code==422
    with SessionLocal.begin() as db:
        shift=db.get(Shift,shift_id);shift.closure_status='approved';shift.approved_by=db.scalar(select(User.id).where(User.role=='manager'));shift.approved_at=shift.closed_at
    assert confirm(manager,pending).status_code==409
    current=report(manager)[0]
    approved=confirm(manager,current);assert approved.status_code==200,approved.text
    assert confirm(manager,current).json()['already_confirmed']
    rule(admin,uid,'20')
    with SessionLocal.begin() as db:
        db.get(Sale,sale_id).refunded=1000
        db.scalar(select(SaleItem).where(SaleItem.sale_id==sale_id)).returned=1
    frozen=report(manager)[0]
    assert frozen['status']=='confirmed' and Decimal(frozen['commission'])==50
    assert frozen['percentage']=='5.00' and frozen['approved_by']
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(CashierCommissionDay))==1


def test_rate_change_requotes_pending_earnings_and_future_rate_waits():
    admin=login('admin@gmail.com');uid,_,_,_=make_sale()
    rule(admin,uid,'5');old=report(admin)[0]
    rule(admin,uid,'7');assert confirm(admin,old).status_code==409
    updated=report(admin)[0];assert Decimal(updated['commission'])==70
    rule(admin,uid,'20',day=DAY+timedelta(days=1))
    assert Decimal(report(admin)[0]['commission'])==70
    make_sale(day=DAY+timedelta(days=1),cashier_id=uid)
    assert Decimal(report(admin,DAY+timedelta(days=1))[0]['commission'])==200


def test_india_date_boundary_and_no_confirmation_of_partial_day():
    admin=login('admin@gmail.com');uid,_,_,_=make_sale(at=datetime(2026,11,2,18,29,59,tzinfo=timezone.utc))
    make_sale(day=DAY+timedelta(days=1),cashier_id=uid,at=datetime(2026,11,2,18,30,tzinfo=timezone.utc))
    rule(admin,uid)
    assert report(admin)[0]['sales_count']==1
    assert report(admin,DAY+timedelta(days=1))[0]['sales_count']==1
    make_sale(day=today(),cashier_id=uid)
    current=report(admin,today())[0]
    assert not current['can_confirm'] and confirm(admin,current).status_code==422


def test_permissions_branch_isolation_and_invalid_rules():
    guest=TestClient(app);assert guest.get('/api/v1/cashier-commissions/days',params={'day':str(DAY)}).status_code==401
    admin=login('admin@gmail.com');manager=login('manager@gmail.com');cashier=login('cashier@gmail.com')
    uid,_,_,_=make_sale(branch=2)
    for action in ('configuration','days?day='+str(DAY)):
        assert cashier.get('/api/v1/cashier-commissions/'+action).status_code==403
    assert manager.get('/api/v1/cashier-commissions/days',params={'day':str(DAY),'branch_id':2}).status_code==403
    assert report(manager)==[]
    assert manager.post('/api/v1/cashier-commissions/rules',json={'cashier_id':uid,'effective_date':str(DAY),'percentage':5}).status_code==403
    rule(admin,uid);row=report(admin)[0];assert confirm(manager,row).status_code==403
    for percentage in ('-1','101','1.234'):
        assert admin.post('/api/v1/cashier-commissions/rules',json={'cashier_id':uid,'effective_date':str(DAY),'percentage':percentage}).status_code==422
    assert admin.post('/api/v1/cashier-commissions/rules',json={'cashier_id':uid,'effective_date':str(DAY),'percentage':5,'product_ids':[999999]}).status_code==422


def test_commission_rounds_each_line_half_up():
    admin=login('admin@gmail.com');uid,_,_,_=make_sale(amount='.10');make_sale(amount='.10',cashier_id=uid)
    rule(admin,uid,'5')
    assert Decimal(report(admin)[0]['commission'])==Decimal('.02')


def test_attendance_alone_adds_no_fixed_daily_wage_and_no_rate_blocks_sales():
    admin=login('admin@gmail.com');uid,sale_id,_,_=make_sale()
    no_rule=report(admin)[0]
    assert no_rule['attendance_confirmed'] and not no_rule['can_confirm']
    assert confirm(admin,no_rule).status_code==422
    with SessionLocal.begin() as db:
        for item in db.scalars(select(SaleItem).where(SaleItem.sale_id==sale_id)):db.delete(item)
        db.delete(db.get(Sale,sale_id))
    attendance=report(admin)[0]
    assert attendance['attendance_confirmed'] and Decimal(attendance['commission'])==0
    assert attendance['sales_count']==0


def test_every_relevant_shift_must_be_approved():
    admin=login('admin@gmail.com');uid,_,_,_=make_sale();make_sale(cashier_id=uid,approved=False)
    rule(admin,uid)
    row=report(admin)[0]
    assert row['shift_count']==2 and not row['attendance_confirmed']
    assert confirm(admin,row).status_code==422
