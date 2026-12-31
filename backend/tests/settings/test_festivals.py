from datetime import timedelta
import json

import pytest
from fastapi.testclient import TestClient

from app.settings import festivals
from app.core.db import SessionLocal
from app.settings.festivals import india_today
from app.main import app
from app.models import Audit, SystemSetting
from conftest import login

LOOK = {'greeting': 'Happy Pongal! · இனிய பொங்கல்', 'effects': ['garland', 'falling'], 'piece': 'petals', 'banner': 'big', 'street': True, 'amount': 'normal', 'speed': 'normal', 'where': 'browse'}


def body(start=0, end=0, **changes):
    today = india_today()
    return {'enabled': True, 'start': str(today + timedelta(days=start)), 'end': str(today + timedelta(days=end)), **LOOK, **changes}


def put(client, ident, data):
    return client.put(f'/api/v1/admin/festivals/{ident}', json=data)


def shown():
    response = TestClient(app).get('/api/v1/festival')
    assert response.status_code == 200, response.text
    return response.json()


def test_shop_shows_a_festival_only_on_its_days(monkeypatch):
    admin = login()
    today = india_today()
    assert shown() is None
    assert put(admin, 'pongal', body(1, 3)).status_code == 200
    seen = []
    for day in range(5):
        monkeypatch.setattr(festivals, 'india_today', lambda day=day: today + timedelta(days=day))
        seen.append((shown() or {}).get('id'))
    assert seen == [None, 'pongal', 'pongal', 'pongal', None]
    monkeypatch.setattr(festivals, 'india_today', lambda: today + timedelta(days=2))
    # The public answer never carries the planned dates.
    assert shown() == {'id': 'pongal', **LOOK}
    assert put(admin, 'pongal', body(1, 3, enabled=False)).status_code == 200
    assert shown() is None


def test_two_festivals_cannot_share_a_day():
    admin = login()
    assert put(admin, 'christmas', body(0, 3)).status_code == 200
    clash = put(admin, 'new-year', body(3, 5))
    assert clash.status_code == 409 and 'Christmas' in clash.json()['detail']
    assert put(admin, 'new-year', body(3, 5, enabled=False)).status_code == 200
    assert put(admin, 'new-year', body(4, 5)).status_code == 200
    # Saving the same festival again is not a clash with itself.
    assert put(admin, 'christmas', body(0, 2)).status_code == 200


@pytest.mark.parametrize('data', [
    body(3, 1), body(0, 60), body(-3, -1), body(start=0, end=0, end_=1), body(greeting='x' * 121), body(effects=['garland'] * 8),
    body(effects=['rain']), body(piece='rain'), body(where='checkout'), body(greeting='bad\u0007'), {**body(), 'start': None}, {**body(), 'start': None, 'end': None},
])
def test_invalid_festivals_are_refused(data):
    assert put(login(), 'pongal', data).status_code == 422
    assert shown() is None


def test_longest_text_fits_and_changes_are_recorded():
    admin = login()
    data = body(0, 59, enabled=False, greeting='"' * 120, banner='small', effects=['garland', 'pictures', 'falling', 'floating', 'fireworks', 'opening', 'tap'], piece='sparkles', street=False)
    assert put(admin, 'national', data).status_code == 200
    assert admin.get('/api/v1/admin/festivals').json()['festivals'] == {'national': data}
    with SessionLocal() as db:
        assert json.loads(db.get(SystemSetting, 'festival:national').value) == data
        assert db.query(Audit).filter(Audit.action == 'settings.festival.update').count() == 1


def test_only_admins_manage_festivals():
    for client in (login('manager@gmail.com'), login('cashier@gmail.com'), login('customer@gmail.com')):
        assert client.get('/api/v1/admin/festivals').status_code == 403
        assert put(client, 'pongal', body()).status_code == 403
    assert TestClient(app).get('/api/v1/admin/festivals').status_code == 401
    assert put(login(), 'halloween', body()).status_code == 404


def test_a_festival_saved_by_the_first_version_still_works():
    today = str(india_today())
    old = {'enabled': True, 'start': today, 'end': today, 'title': 'Happy Diwali', 'message': 'Good health', 'color': 'red', 'piece': 'balloons', 'amount': 'many', 'whole_page': False}
    with SessionLocal.begin() as db:
        db.add(SystemSetting(key='festival:diwali', value=json.dumps(old)))
    result = shown()
    assert (result['id'], result['greeting'], result['piece'], result['amount']) == ('diwali', 'Happy Diwali · Good health', 'confetti', 'many')
    assert 'falling' not in result['effects'] and 'garland' in result['effects']


def test_an_empty_greeting_and_no_effects_are_allowed():
    admin = login()
    assert put(admin, 'onam', body(greeting='  ', effects=[], street=False)).status_code == 200
    assert shown()['greeting'] == '' and shown()['effects'] == []
