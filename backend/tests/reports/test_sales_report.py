"""Sales & reports: totals, comparisons, records and the Excel workbook."""
from datetime import datetime, timedelta
from decimal import Decimal
from io import BytesIO
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import ZipFile

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import Order, OrderItem, Sale, User, Variant, now
from app.reports.sales_report import IST, today
from conftest import login

URL='/api/v1/reports/sales/'
DAY=lambda back=0:(today()-timedelta(days=back)).isoformat()
D=lambda x:Decimal(str(x))

def get(client,path='summary',**params):
    r=client.get(URL+path,params={'start':DAY(6),'end':DAY(),**params});assert r.status_code==200,r.text;return r
def act(client,url,data):
    r=client.post('/api/v1/'+url,json=data,headers={'Idempotency-Key':str(uuid4())});assert r.status_code in (200,201),r.text;return r.json()
def bill(client,items,branch=1,method='upi',**changes):
    return act(client,'sales',{'branch_id':branch,'customer_name':'Kavitha','customer_mobile':'9876500001','payment_method':method,'items':[{'variant_id':v,'quantity':q} for v,q in items],**changes})
def move(ident,days,model=Sale,hour=10):
    """Puts a bill on an earlier day, at a fixed hour in India."""
    with SessionLocal.begin() as db:db.get(model,ident).created_at=datetime.combine(today()-timedelta(days=days),datetime.min.time(),IST)+timedelta(hours=hour)
def online(total,days=0,status='completed',discount=0,fee=0,branch=1):
    with SessionLocal.begin() as db:
        shopper=db.scalar(select(User.id).where(User.role=='customer'));sub=D(total)
        o=Order(user_id=shopper,branch_id=branch,method='delivery',phone='+91 98765 43210',status=status,subtotal=sub,discount=discount,delivery_fee=fee,total=sub-discount+fee,pickup_code='1',reserved_active=False);db.add(o);db.flush()
        db.add(OrderItem(order_id=o.id,variant_id=10,name='Toor Dal · 1 kg sealed pack',unit='pack',quantity=2,price=sub/2,line_total=sub));ident=o.id
    move(ident,days,Order);return ident


def test_figures_agree_with_the_dashboard_and_every_breakdown_adds_up():
    admin=login()
    first=bill(admin,[(1,'3'),(4,'1')]);other=login('manager@gmail.com');bill(other,[(10,'2')],method='card')
    line=admin.get(f"/api/v1/sales/{first['id']}").json()['items'][0]
    act(admin,f"sales/{first['id']}/return-exchange",{'returns':[{'item_id':line['id'],'quantity':'1','condition':'sellable'}],'replacements':[{'variant_id':11,'quantity':'2'}],'settlement_method':'upi','reason':'Changed mind'})
    online(100,discount=10,fee=30);online(500,status='placed')
    data=get(admin).json();t=data['now']['total']
    # 78*3+245 less 78 returned plus 62*2 given, and 165*2; online is 100-10+30.
    assert (D(t['pos']),D(t['online']),D(t['returns']),D(t['exchanged']))==(855,120,78,124)
    assert (t['bills'],t['orders'],t['customers'],D(t['offers']),D(t['average']))==(2,1,2,10,325)
    dash=admin.get('/api/v1/dashboard',params={'start':DAY(6),'end':DAY()}).json();assert D(dash['period_sales'])==D(t['net'])==975
    total=lambda key:sum(D(x['total']) for x in data[key])
    assert total('products')==total('groups')==D(t['net'])-D(t['delivery'])==945
    assert total('branches')==975 and total('cashiers')==855 and len(data['cashiers'])==2
    assert {x['id']:D(x['total']) for x in data['payments']}=={'upi':479,'card':330,'unknown':120}
    for part in ('days','hours'):assert sum(D(x['net']) for x in data['now'][part])==975
    assert len(data['now']['days'])==7 and data['before'] is None and data['products'][0]['before_total'] is None


def test_two_periods_stand_side_by_side():
    admin=login()
    bill(admin,[(1,'2')]);move(bill(admin,[(1,'1'),(4,'1')])['id'],7);move(bill(admin,[(6,'1')])['id'],20)
    data=get(admin,start=DAY(),end=DAY(),compare_start=DAY(7),compare_end=DAY(7)).json()
    assert (D(data['now']['total']['net']),D(data['before']['total']['net']))==(156,323)
    rows={x['id']:(D(x['total']),D(x['before_total'])) for x in data['products']};assert rows=={1:(156,78),4:(0,245)}
    assert [D(h['net']) for h in data['before']['hours'] if h['bills']]==[323] and data['before']['hours'][10]['bills']==1
    # The last minute of a day in India belongs to that day, not to the next.
    late=bill(admin,[(1,'1')])['id'];move(late,3,hour=23.99)
    assert get(admin,start=DAY(3),end=DAY(3)).json()['now']['total']['bills']==1


def test_records_can_be_searched_filtered_sorted_and_paged():
    admin=login();a=bill(admin,[(1,'2')]);b=bill(admin,[(4,'1')],method='cash',amount_tendered='300');o=online(400)
    listed=get(admin,'records',page=1,page_size=2).json();assert (listed['total'],len(listed['items']),D(listed['net']))==(3,2,801)
    find=lambda **p:[x['number'] for x in get(admin,'records',**p).json()]
    assert find(sort='highest')==[f'ORD-{o:06d}',b['number'],a['number']]
    assert find(search='groundnut')==[b['number']] and find(search=a['number'].lower())==[a['number']] and find(search='100%')==[]
    assert find(kind='online')==[f'ORD-{o:06d}'] and find(payment='cash')==[b['number']] and find(returned=True)==[]
    row=next(x for x in get(admin,'records').json() if x['number']==a['number']);assert row['cashier']=='Store Owner' and row['branch']=='Central Market' and D(row['net'])==156


def test_managers_see_their_branch_and_only_the_owner_sees_profit():
    admin=login();manager=login('manager@gmail.com');other=bill(admin,[(1,'1')])['id'];bill(manager,[(1,'2')])
    with SessionLocal.begin() as db:db.get(Variant,1).cost_price=60;db.get(Sale,other).branch_id=2
    mine=get(manager).json();assert D(mine['now']['total']['net'])==156 and mine['branches']==[] and 'profit' not in mine
    assert len(get(manager,'records').json())==1
    profit=get(admin).json()['profit'][0];assert (D(profit['amount']),D(profit['sales']))==(54,234)
    span={'start':DAY(),'end':DAY()}
    assert manager.get(URL+'summary',params={**span,'branch_id':2}).status_code==403
    for who in ('cashier@gmail.com','inventory@gmail.com'):
        for path in ('summary','records','export'):assert login(who).get(URL+path,params=span).status_code==403
    for bad in ({'end':DAY(-1)},{'start':DAY(400)},{'start':DAY(),'end':DAY(2)},{'compare_start':DAY(3)}):assert admin.get(URL+'summary',params={**span,**bad}).status_code==422,bad


def test_excel_holds_every_sheet_with_real_numbers_and_dates():
    admin=login();first=bill(admin,[(1,'2'),(3,'0.75')]);move(bill(admin,[(4,'1')])['id'],8);online(100)
    for extra in ({},{'compare_start':DAY(20),'compare_end':DAY(14)}):
        r=get(admin,'export',start=DAY(13),**extra);assert f'CHINNU_Sales_{DAY(13)}' in r.headers['content-disposition']
        with ZipFile(BytesIO(r.content)) as z:
            ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
            names=[x.get('name') for x in ElementTree.fromstring(z.read('xl/workbook.xml')).iter('{%s}sheet'%ns['m'])]
            assert names==['Summary','Date wise','Week wise','Month wise','Products','Groups','Branches','Cashiers','Payments','Bills','Items sold']
            book={name:[[(c.findtext('.//m:t',None,ns) or c.findtext('m:v',None,ns)) for c in row] for row in ElementTree.fromstring(z.read(f'xl/worksheets/sheet{i}.xml')).iter('{%s}row'%ns['m'])] for i,name in enumerate(names,1)}
        net=D('556.50');assert D(next(r for r in book['Summary'] if r[0]=='Net sales')[1])==net
        for name in ('Date wise','Week wise','Month wise','Bills'):assert sum(D(r[-1]) for r in book[name][1:])==net,name
        assert len(book['Date wise'])==15 and len(book['Bills'])==4 and len(book['Items sold'])==5
