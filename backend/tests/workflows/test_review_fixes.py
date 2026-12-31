"""Regressions: account linking, failed deliveries, exchange totals, throttling and auditing."""
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from uuid import uuid4
import csv, io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select

from app.core.db import SessionLocal, engine
from app.main import app
from app.models import Audit, Movement, Order, Sale, Stock, now
from conftest import login


def post(client, path, data):
    return client.post('/api/v1' + path, json=data, headers={'Idempotency-Key': str(uuid4())})


def test_email_never_links_an_existing_account_to_a_new_phone():
    victim = TestClient(app).post('/api/v1/auth/register', json={'name': 'Victim', 'email': 'victim@example.test', 'password': 'longpassword1'})
    assert victim.status_code == 201
    other = TestClient(app)
    otp = other.post('/api/v1/auth/otp/request', json={'phone': '9123456789'}).json()['development_otp']
    body = {'phone': '9123456789', 'otp': otp, 'name': 'Someone', 'email': 'victim@example.test'}
    assert other.post('/api/v1/auth/otp/verify', json=body).status_code == 409
    # The same OTP still works once the email is removed, and creates a separate account.
    created = other.post('/api/v1/auth/otp/verify', json={**body, 'email': None})
    assert created.status_code == 200 and created.json()['user']['id'] != victim.json()['user']['id']


def stock():
    with SessionLocal() as db:
        row = db.scalar(select(Stock).where(Stock.branch_id == 1, Stock.variant_id == 1))
        return row.on_hand, row.reserved


def dispatched():
    admin, shopper = login('admin@gmail.com'), login('customer@gmail.com')
    driver_id = admin.post('/api/v1/admin/users', json={'name': 'Driver', 'email': 'driver@example.test', 'password': 'DriverPass!2026', 'role': 'delivery', 'branch_id': 1}).json()['id']
    ident = post(shopper, '/orders', {'items': [{'variant_id': 1, 'quantity': '2'}], 'method': 'delivery', 'latitude': 11.341, 'longitude': 77.7172, 'branch_id': 1, 'address': 'Street', 'phone': '9876543210'}).json()['id']
    for action in ('confirm', 'prepare', 'ready'):
        assert post(admin, f'/orders/{ident}/transition', {'action': action}).status_code == 200
    assert admin.post(f'/api/v1/orders/{ident}/assign-delivery', json={'delivery_user_id': driver_id}).status_code == 200
    driver = TestClient(app)
    token = driver.post('/api/v1/delivery/auth/login', json={'email': 'driver@example.test', 'password': 'DriverPass!2026'}).json()['token']
    driver.headers['Authorization'] = 'Bearer ' + token
    assert start(driver, ident).status_code == 200
    return admin, shopper, driver, ident


def start(driver, ident):
    # The mobile app always sends this same key for an order.
    return driver.post(f'/api/v1/delivery/orders/{ident}/start', headers={'Idempotency-Key': f'start-{ident}'})


def test_failed_delivery_can_be_retried_to_completion():
    before = stock()
    admin, _, driver, ident = dispatched()
    assert stock() == (before[0] - 2, before[1])
    assert driver.post(f'/api/v1/delivery/orders/{ident}/failed', json={'reason': 'Customer absent'}).status_code == 200
    assert post(admin, f'/orders/{ident}/transition', {'action': 'retry_delivery'}).status_code == 422
    retried = post(admin, f'/orders/{ident}/transition', {'action': 'retry_delivery', 'note': 'Try tomorrow'})
    assert retried.status_code == 200 and retried.json()['status'] == 'ready'
    assert stock() == (before[0], before[1] + 2)
    detail = admin.get(f'/api/v1/delivery/operations/{ident}').json()
    assert detail['delivery_state'] == 'assigned' and detail['can_assign'] and detail['started_at'] is None
    assert start(driver, ident).status_code == 200
    assert start(driver, ident).status_code == 200  # A network retry does not dispatch twice.
    assert stock() == (before[0] - 2, before[1])
    assert admin.get(f'/api/v1/delivery/operations/{ident}').json()['delivery_state'] == 'in_transit'
    assert driver.post(f'/api/v1/orders/{ident}/payment', json={'payment_method': 'upi'}).status_code == 200
    with SessionLocal() as db:
        code = db.get(Order, ident).pickup_code
    assert post(driver, f'/delivery/orders/{ident}/complete', {'otp': code}).status_code == 200
    assert stock() == (before[0] - 2, before[1])


def test_failed_delivery_can_be_cancelled_with_stock_returned():
    before = stock()
    admin, shopper, driver, ident = dispatched()
    body = {'action': 'cancel_delivery', 'note': 'Customer refused'}
    assert post(shopper, f'/orders/{ident}/transition', body).status_code == 409
    assert post(driver, f'/orders/{ident}/transition', body).status_code == 403
    assert post(admin, f'/orders/{ident}/transition', body).status_code == 200
    assert stock() == before
    assert admin.get(f'/api/v1/orders/{ident}').json()['display_status'] == 'rejected'
    assert post(admin, f'/orders/{ident}/transition', body).status_code == 409
    assert stock() == before
    with SessionLocal() as db:
        assert db.scalar(select(func.sum(Movement.delta)).where(Movement.reference == f'ORD-{ident}')) == 0


def test_paid_failed_delivery_is_retried_not_cancelled():
    admin, _, driver, ident = dispatched()
    assert driver.post(f'/api/v1/orders/{ident}/payment', json={'payment_method': 'upi'}).status_code == 200
    assert post(admin, f'/orders/{ident}/transition', {'action': 'cancel_delivery', 'note': 'Refused'}).status_code == 409
    assert post(admin, f'/orders/{ident}/transition', {'action': 'retry_delivery', 'note': 'Refused'}).status_code == 200


@pytest.mark.parametrize('replacement,net', [(1, '78'), (2, '375'), (None, '0')])
def test_exchange_value_is_kept_in_sales_reports(replacement, net):
    admin = login('admin@gmail.com')
    sale = post(admin, '/sales', {'branch_id': 1, 'items': [{'variant_id': 1, 'quantity': '1'}], 'customer_mobile': '9876543210', 'customer_name': 'Buyer', 'payment_method': 'upi'}).json()['id']
    item = admin.get(f'/api/v1/sales/{sale}').json()['items'][0]['id']
    done = post(admin, f'/sales/{sale}/return-exchange', {'returns': [{'item_id': item, 'quantity': '1', 'condition': 'sellable'}], 'replacements': [{'variant_id': replacement, 'quantity': '1'}] if replacement else [], 'settlement_method': 'upi', 'reason': 'Swap'})
    assert done.status_code == 200, done.text
    for url in ('/api/v1/dashboard', '/api/v1/dashboard?branch_id=1'):
        data = admin.get(url).json()
        assert Decimal(str(data['net_sales'])) == Decimal(str(data['pos_sales'])) == Decimal(net)
        assert len(data['trend']) == 7 and Decimal(str(data['trend'][-1]['pos'])) == Decimal(net)
        assert data['sales_count'] == 1
    assert Decimal(str(admin.get('/api/v1/dashboard?branch_id=2').json()['net_sales'])) == 0
    report = list(csv.DictReader(io.StringIO(admin.get('/api/v1/reports/sales.csv').text)))
    assert Decimal(report[0]['net']) == Decimal(net)


def test_login_lockout_is_limited_to_the_offending_address():
    client = TestClient(app)
    def attempt(address, password):
        return client.post('/api/v1/auth/login', json={'email': 'manager@gmail.com', 'password': password}, headers={'X-Real-IP': address}).status_code
    assert [attempt('10.0.0.1', 'wrong') for _ in range(10)] == [401] * 10
    assert attempt('10.0.0.1', 'DemoGrocery!2026') == 429
    assert attempt('10.0.0.2', 'DemoGrocery!2026') == 200


def test_customer_type_changes_are_audited_once():
    cashier = login('cashier@gmail.com')
    for kind in ('retailer', 'wholesaler', 'wholesaler'):
        assert cashier.post('/api/v1/pos/customers/prepare', json={'branch_id': 1, 'customer_mobile': '9876543210', 'customer_name': 'Buyer', 'customer_type': kind}).status_code == 200
    with SessionLocal() as db:
        entries = db.scalars(select(Audit).where(Audit.action == 'pos.customer_type_changed')).all()
        assert [(e.details['before'], e.details['after']) for e in entries] == [('retailer', 'wholesaler')]


def test_catalogue_and_dashboard_query_counts_do_not_grow_with_data():
    admin, statements = login('admin@gmail.com'), []
    def record(*args): statements.append(args[2])
    event.listen(engine, 'before_cursor_execute', record)
    try:
        assert len(admin.get('/api/v1/catalogue').json()) == 8
        assert len(statements) <= 4
        statements.clear()
        assert admin.get('/api/v1/dashboard').status_code == 200
        assert len(statements) <= 13
    finally:
        event.remove(engine, 'before_cursor_execute', record)


def test_dashboard_period_ranking_and_scope():
    admin = login('admin@gmail.com')
    def sell(branch, variant, quantity):
        r = post(admin, '/sales', {'branch_id': branch, 'items': [{'variant_id': variant, 'quantity': quantity}], 'customer_mobile': '9876543210', 'customer_name': 'Buyer', 'payment_method': 'upi'})
        assert r.status_code == 201, r.text
        return r.json()['id']
    today, second, yesterday, older = sell(1, 1, '2'), sell(1, 1, '1'), sell(1, 2, '1'), sell(1, 1, '3')
    with SessionLocal.begin() as db:
        db.get(Sale, second).branch_id = 2
        db.get(Sale, yesterday).created_at = now() - timedelta(days=1)
        db.get(Sale, older).created_at = now() - timedelta(days=8)
        amounts = {i: db.get(Sale, i).total for i in (today, second, yesterday, older)}
        stock = db.scalar(select(Stock).where(Stock.branch_id == 1, Stock.variant_id == 3))
        stock.on_hand, stock.reorder = 1, 50
    money = lambda value: Decimal(str(value))
    data = admin.get('/api/v1/dashboard').json()
    assert money(data['today_sales']) == amounts[today] + amounts[second] and data['today_bills'] == 2
    assert money(data['yesterday_sales']) == amounts[yesterday]
    assert money(data['period_sales']) == amounts[today] + amounts[second] + amounts[yesterday]
    assert money(data['previous_sales']) == amounts[older]
    assert sum(money(b['total']) for b in data['branch_sales']) == money(data['period_sales'])
    assert sum(money(p['total']) for p in data['top_products']) == money(data['period_sales'])
    assert data['low_items'][0]['branch'] and money(data['low_items'][0]['available']) == 1

    month = admin.get('/api/v1/dashboard?days=30').json()
    assert len(month['trend']) == 30 and money(month['period_sales']) == sum(amounts.values())
    assert admin.get('/api/v1/dashboard?days=31').status_code == 422

    # A returned item leaves the ranking, and a manager only ever sees their own branch.
    item = admin.get(f'/api/v1/sales/{today}').json()['items'][0]['id']
    assert post(admin, f'/sales/{today}/return-exchange', {'returns': [{'item_id': item, 'quantity': '2', 'condition': 'sellable'}], 'replacements': [], 'settlement_method': 'upi', 'reason': 'Back'}).status_code == 200
    mine = login('manager@gmail.com').get('/api/v1/dashboard?branch_id=2').json()
    assert mine['branch_sales'] == [] and money(mine['today_sales']) == 0
    assert [money(p['total']) for p in mine['top_products']] == [amounts[yesterday]]


def test_dashboard_custom_dates():
    admin = login('admin@gmail.com')
    india = timezone(timedelta(hours=5, minutes=30))
    today = now().astimezone(india).date()
    first, last = today - timedelta(days=20), today - timedelta(days=18)
    def at(day, *clock): return datetime.combine(day, time(*clock), india)
    # Midnight in India decides the day: the edges belong to the range, the moments around them do not.
    moments = {'before': at(first - timedelta(days=1), 23, 59, 59), 'opens': at(first, 0, 0), 'closes': at(last, 23, 59, 59), 'after': at(last + timedelta(days=1), 0, 0), 'now': None}
    amounts = {}
    for count, (name, moment) in enumerate(moments.items(), 1):
        r = post(admin, '/sales', {'branch_id': 1, 'items': [{'variant_id': 1, 'quantity': str(count)}], 'customer_mobile': '9876543210', 'customer_name': 'Buyer', 'payment_method': 'upi'})
        assert r.status_code == 201, r.text
        with SessionLocal.begin() as db:
            sale = db.get(Sale, r.json()['id'])
            amounts[name] = sale.total
            if moment: sale.created_at = moment
    money = lambda value: Decimal(str(value))
    def ask(start, end): return admin.get(f'/api/v1/dashboard?start={start}&end={end}')
    data = ask(first, last).json()
    inside = amounts['opens'] + amounts['closes']
    assert [t['day'] for t in data['trend']] == [(first + timedelta(days=i)).isoformat() for i in range(3)]
    assert money(data['period_sales']) == inside == sum(money(t['pos']) for t in data['trend'])
    assert sum(money(p['total']) for p in data['top_products']) == inside
    assert sum(money(b['total']) for b in data['branch_sales']) == inside
    assert money(data['previous_sales']) == amounts['before']
    # Today's card does not depend on the chosen dates.
    assert money(data['today_sales']) == amounts['now'] and data['today_bills'] == 1
    one = ask(last, last).json()
    assert len(one['trend']) == 1 and money(one['period_sales']) == amounts['closes'] and money(one['previous_sales']) == 0
    assert money(ask(today, today).json()['period_sales']) == amounts['now']
    assert len(ask(today - timedelta(days=365), today).json()['trend']) == 366
    for start, end in ((last, first), (today, today + timedelta(days=1)), (today - timedelta(days=366), today), ('0001-01-01', '0001-01-02')):
        assert ask(start, end).status_code == 422, (start, end)
    assert admin.get(f'/api/v1/dashboard?start={first}').status_code == 422
    mine = login('manager@gmail.com').get(f'/api/v1/dashboard?branch_id=2&start={first}&end={last}').json()
    assert money(mine['period_sales']) == inside and mine['branch_sales'] == []
