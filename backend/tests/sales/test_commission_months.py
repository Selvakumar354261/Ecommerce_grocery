"""Monthly salary view: totals, bulk confirmation and export."""
import csv
import io
from datetime import timedelta
from decimal import Decimal
from sqlalchemy import event,func,select
from app.core.db import SessionLocal,engine
from app.models import Audit,User
from app.models.commission_models import CashierCommissionDay
from app.sales.commissions import today
from conftest import login
from test_cashier_commissions import DAY,make_sale,report,rule

BASE='/api/v1/cashier-commissions'


def summary(client,start=DAY,end=DAY+timedelta(days=9),**extra):
    response=client.get(BASE+'/summary',params={'start':str(start),'end':str(end),**extra})
    assert response.status_code==200,response.text
    return response.json()


def ready(person):
    return [{'cashier_id':person['cashier_id'],'branch_id':person['branch_id'],'earning_date':d['earning_date'],'fingerprint':d['fingerprint']} for d in person['days'] if d['can_confirm']]


def confirm_days(client,items,note=''):return client.post(BASE+'/confirm-days',json={'items':items,'note':note})


def saved():
    with SessionLocal() as db:return db.scalar(select(func.count()).select_from(CashierCommissionDay))


def test_month_matches_daily_figures_and_uses_the_rate_of_each_day():
    admin=login('admin@gmail.com');uid,*_=make_sale();make_sale(day=DAY+timedelta(days=1),cashier_id=uid);make_sale(day=DAY+timedelta(days=4),cashier_id=uid,approved=False)
    rule(admin,uid,'5');rule(admin,uid,'10',day=DAY+timedelta(days=1))
    data=summary(admin);person=data['rows'][0]
    assert [Decimal(d['commission']) for d in person['days']]==[50,100,100]
    for d in person['days']:
        daily=report(admin,DAY+(timedelta(days=int(d['earning_date'][-2:])-DAY.day)))[0]
        assert (daily['fingerprint'],daily['commission'],daily['can_confirm'])==(d['fingerprint'],d['commission'],d['can_confirm'])
    assert Decimal(person['commission'])==Decimal(data['totals']['pending'])==250 and person['ready_days']==2
    assert person['days'][2]['blockers'] and 'lines' not in person['days'][0]


def test_bulk_confirmation_is_repeatable_audited_and_moves_the_totals():
    admin=login('admin@gmail.com');uid,*_=make_sale();make_sale(day=DAY+timedelta(days=1),cashier_id=uid);rule(admin,uid)
    items=ready(summary(admin)['rows'][0])
    assert confirm_days(admin,items,'November').json()=={'confirmed':2,'already_confirmed':0}
    assert confirm_days(admin,items).json()=={'confirmed':0,'already_confirmed':2}
    rule(admin,uid,'50')
    person=summary(admin)['rows'][0]
    assert Decimal(person['confirmed'])==100 and Decimal(person['pending'])==0 and person['ready_days']==0
    assert person['days'][0]['approval_note']=='November'
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(Audit).where(Audit.action=='cashier_commission.confirmed'))==2


def test_one_changed_day_saves_nothing():
    admin=login('admin@gmail.com');uid,*_=make_sale();make_sale(day=DAY+timedelta(days=1),cashier_id=uid);rule(admin,uid)
    items=ready(summary(admin)['rows'][0])
    make_sale(day=DAY+timedelta(days=1),cashier_id=uid)
    response=confirm_days(admin,items)
    assert response.status_code==409 and '03 Nov 2026' in response.json()['detail'] and saved()==0
    assert confirm_days(admin,items[:1]*2).status_code==422 and confirm_days(admin,[]).status_code==422


def test_monthly_access_and_period_limits():
    admin=login('admin@gmail.com');manager=login('manager@gmail.com');cashier=login('cashier@gmail.com')
    uid,*_=make_sale();make_sale(cashier_id=uid,branch=2);rule(admin,uid)
    params={'start':str(DAY),'end':str(DAY)}
    assert cashier.get(BASE+'/summary',params=params).status_code==cashier.get(BASE+'/summary.csv',params=params).status_code==403
    assert manager.get(BASE+'/summary',params={**params,'branch_id':2}).status_code==403
    assert [r['branch_id'] for r in summary(manager)['rows']]==[1]
    everything=[i for r in summary(admin)['rows'] for i in ready(r)]
    assert len(everything)==2 and confirm_days(manager,everything).status_code==403 and saved()==0
    assert confirm_days(admin,everything).json()['confirmed']==2
    for start,end in ((DAY,DAY-timedelta(days=1)),(DAY,DAY+timedelta(days=31)),(today(),today()+timedelta(days=1))):
        assert admin.get(BASE+'/summary',params={'start':str(start),'end':str(end)}).status_code==422


def test_missing_rates_are_flagged_and_export_is_safe_to_open():
    admin=login('admin@gmail.com');uid,*_=make_sale()
    assert summary(admin)['rows'][0]['days'][0]['needs_rate']
    rule(admin,uid)
    with SessionLocal.begin() as db:db.get(User,uid).name='=HYPERLINK("x")'
    response=admin.get(BASE+'/summary.csv',params={'start':str(DAY),'end':str(DAY)})
    rows=list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert rows[0]['cashier'].startswith("'=") and Decimal(rows[0]['commission'])==50 and rows[0]['status']=='pending'


def test_month_does_not_run_a_query_per_day():
    admin,statements=login('admin@gmail.com'),[]
    uid,*_=make_sale()
    for n in range(1,8):make_sale(day=DAY+timedelta(days=n),cashier_id=uid)
    def record(*args):statements.append(args[2])
    event.listen(engine,'before_cursor_execute',record)
    try:summary(admin)
    finally:event.remove(engine,'before_cursor_execute',record)
    assert len(statements)<=15
