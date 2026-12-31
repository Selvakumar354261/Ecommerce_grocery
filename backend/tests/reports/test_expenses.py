"""Shop expenses: totals, who may see them, and cash taken out of a till."""
from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import select

from app.core.db import SessionLocal
from app.reports.expenses import today
from app.models import Audit, Expense, Shift
from app.importers.xlsx_import import product_rows
from conftest import login

URL='/api/v1/expenses'
DAY=lambda back=0:(today()-timedelta(days=back)).isoformat()
SPAN={'start':DAY(6),'end':DAY()}
PNG=b'\x89PNG\r\n\x1a\n'+b'0'*50

def key():return {'Idempotency-Key':str(uuid4())}
def body(**changes):return {'branch_id':1,'category':'Rent','amount':'500','spent_on':DAY(),'method':'cash',**changes}
def add(client,headers=None,**changes):return client.post(URL,json=body(**changes),headers=headers or key())
def ok(client,**changes):
    r=add(client,**changes);assert r.status_code==201,r.text;return r.json()
def get(client,path='',**params):
    r=client.get(URL+path,params={**SPAN,**params});assert r.status_code==200,r.text;return r.json()
def till(client):return next(x for x in client.get('/api/v1/shifts',params={'branch_id':1}).json() if x['closure_status']=='open')


def test_expenses_add_up_by_type_payment_branch_and_day():
    admin=login()
    ok(admin,amount='1000.50');ok(admin,category='wages',amount='2000',method='bank',branch_id=2);ok(admin,category='Temple gift',amount='100',method='upi',spent_on=DAY(2),paid_to='Murugan',note='100% paid')
    ok(admin,category='TEMPLE GIFT',amount='50',spent_on=DAY(8))
    s=get(admin,'/summary')
    assert (s['total'],s['previous'],s['count'])==('3100.50','50.00',3)
    assert [(x['name'],x['total']) for x in s['kinds']]==[('Wages','2000.00'),('Rent','1000.50'),('Temple gift','100.00')]
    assert {x['name']:x['total'] for x in s['methods']}=={'bank':'2000.00','cash':'1000.50','upi':'100.00'}
    assert [x['total'] for x in s['branches']]==['2000.00','1100.50'] and len(s['trend'])==7 and s['trend'][4]['total']=='100.00'
    assert get(admin,'/summary',branch_id=1)['total']=='1100.50'
    assert [x['paid_to'] for x in get(admin,search='100%')]==['Murugan'] and get(admin,search='100_')==[] and len(get(admin,category='Rent'))==1
    page=get(admin,page=1,page_size=2);assert page['total']==3 and len(page['items'])==2
    options=admin.get(URL+'/options',params={'branch_id':1}).json();assert options['kinds'][-1]=='Temple gift' and options['paid_to']==['Murugan']
    assert admin.get('/api/v1/dashboard').json()['period_expenses'] in ('3100.50',3100.5)
    rows=product_rows(admin.get(URL+'/export',params=SPAN).content,('date','branch','type','paid_to','note','paid_by','amount','added_by'),'Expenses',5000)
    assert len(rows)==3 and sum(Decimal(x['amount']) for x in rows)==Decimal('3100.5')


def test_wrong_entries_are_refused_and_a_repeated_request_counts_once():
    admin=login()
    for bad in ({'amount':'0'},{'amount':'1.234'},{'spent_on':DAY(-1)},{'spent_on':'0202-01-01'},{'category':' '},{'method':'gold'},{'shift_id':1,'method':'upi'}):assert add(admin,**bad).status_code==422,bad
    assert add(admin,branch_id=99).status_code==404
    same=key();first=add(admin,same).json();assert add(admin,same).json()['id']==first['id'] and add(admin,same,amount='9').status_code==409
    assert get(admin,'/summary')['count']==1
    assert admin.get(URL,params={'start':DAY(),'end':DAY(3)}).status_code==422 and admin.get(URL,params={'start':DAY(500),'end':DAY()}).status_code==422


def test_managers_see_their_own_branch_and_others_see_nothing():
    admin=login();manager=login('manager@gmail.com');branch=manager.get('/api/v1/auth/me').json()['user']['branch_id'];other=2 if branch==1 else 1
    mine=ok(manager,branch_id=branch);theirs=ok(admin,branch_id=other)
    assert [x['id'] for x in get(manager)]==[mine['id']] and get(manager,'/summary')['total']=='500.00'
    assert add(manager,branch_id=other).status_code==403 and manager.get(URL,params={**SPAN,'branch_id':other}).status_code==403
    assert manager.put(f"{URL}/{theirs['id']}",json=body(branch_id=branch)).status_code==403 and manager.put(f"{URL}/{mine['id']}",json=body(branch_id=other)).status_code==403
    assert manager.get(f"{URL}/{theirs['id']}/bill").status_code==403 and manager.post(f"{URL}/{theirs['id']}/remove",json={'reason':'mistake'}).status_code==403
    for client in (login('cashier@gmail.com'),login('inventory@gmail.com'),login('customer@gmail.com')):
        assert add(client).status_code==403 and client.get(URL,params=SPAN).status_code==403 and client.get(URL+'/summary',params=SPAN).status_code==403


def test_cash_from_a_till_lowers_what_the_cashier_hands_over():
    admin=login();cashier=login('cashier@gmail.com')
    ident=cashier.get('/api/v1/shifts/open-state',params={'branch_id':1}).json()['id']
    with SessionLocal.begin() as db:db.get(Shift,ident).opening_cash=1000
    assert {'id':ident,'cash':'1000.00'}.items()<=next(x for x in admin.get(URL+'/options',params={'branch_id':1}).json()['tills'] if x['id']==ident).items()
    assert '₹1,000.00' in add(admin,shift_id=ident,amount='1000.01').json()['detail']
    tea=ok(admin,shift_id=ident,amount='300',category='Tea & food');assert tea['till'] and not tea['till_closed']
    assert add(admin,shift_id=ident,branch_id=2).status_code==422 and add(admin,shift_id=ident,spent_on=DAY(3)).status_code==422
    change=lambda **x:admin.put(f"{URL}/{tea['id']}",json=body(category='Tea & food',**x))
    assert change(shift_id=ident,amount='1000').status_code==200 and change(shift_id=ident,amount='1001').status_code==409 and change(shift_id=ident,amount='250').status_code==200
    shown=till(cashier);assert (shown['current_expected'],shown['till_expenses'])==('750.00','250.00')
    gone=ok(admin,shift_id=ident,amount='50');assert admin.post(f"{URL}/{gone['id']}/remove",json={'reason':'typed twice'}).status_code==200
    closed=cashier.post(f'/api/v1/shifts/{ident}/close',json={'branch_id':1,'cash':'750','card':'0','upi':'0'},headers=key());assert closed.status_code==200 and closed.json()['variance']=='0.00',closed.text
    # The count is final now: money stays, words may be corrected.
    assert change(shift_id=ident,amount='200').status_code==409 and change(amount='250',method='upi').status_code==409 and add(admin,shift_id=ident,amount='1').status_code==409
    assert admin.post(f"{URL}/{tea['id']}/remove",json={'reason':'mistake'}).status_code==409
    assert change(shift_id=ident,amount='250',note='for guests').json()['note']=='for guests'


def test_changes_and_removals_are_kept_on_record():
    admin=login();item=ok(admin);at=f"{URL}/{item['id']}"
    assert admin.put(at,json=body(amount='450',note='less')).json()['amount']=='450.00'
    assert admin.post(at+'/remove',json={'reason':' '}).status_code==422 and admin.post(at+'/remove',json={'reason':'Entered twice'}).status_code==200
    assert get(admin)==[] and get(admin,'/summary')['total'] in ('0','0.00') and get(admin,removed='true')[0]['remove_reason']=='Entered twice'
    assert admin.put(at,json=body()).status_code==409 and admin.post(at+'/remove',json={'reason':'again'}).status_code==409
    with SessionLocal() as db:
        assert [x.action for x in db.scalars(select(Audit).where(Audit.action.like('expense.%')).order_by(Audit.id))]==['expense.add','expense.change','expense.remove']
        assert db.scalar(select(Audit.details).where(Audit.action=='expense.change'))=={'amount':['500.00','450.00'],'note':['','less']} and db.get(Expense,item['id'])


def test_a_bill_photo_is_kept_private_and_checked():
    admin=login();item=ok(admin);at=f"{URL}/{item['id']}/bill"
    assert admin.get(at).status_code==404 and admin.put(at,content=b'<html>').status_code==422 and admin.put(at,content=PNG+b'0'*5_000_001).status_code==422
    assert admin.put(at,params={'filename':'C:\\x\\eb.png'},content=PNG).json()=={'bill':'eb.png'}
    shown=admin.get(at);assert shown.content==PNG and shown.headers['content-type']=='image/png' and shown.headers['x-content-type-options']=='nosniff'
    assert get(admin)[0]['bill']=='eb.png' and login('cashier@gmail.com').get(at).status_code==403
