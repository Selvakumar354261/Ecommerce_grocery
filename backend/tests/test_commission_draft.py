from decimal import Decimal
from conftest import login
from test_cashier_commissions import make_sale,rule,DAY


def draft(client,uid,day=DAY):
    result=client.get('/api/v1/cashier-commissions/rules/draft',params={'cashier_id':uid,'effective_date':str(day)})
    assert result.status_code==200,result.text
    return result.json()


def test_editor_starts_empty_and_loads_existing_uniform_and_product_rates():
    admin=login('admin@gmail.com');uid,_,_,pid=make_sale()
    empty=draft(admin,uid)
    assert empty['expected_rule_id']==0 and all(not p['selected'] and p['percentage']=='' for p in empty['rows'])
    assert sum(g['count'] for g in empty['groups'])==len(empty['rows'])
    rule(admin,uid,'5')
    uniform=draft(admin,uid)
    assert all(p['selected'] and Decimal(p['percentage'])==5 for p in uniform['rows'])
    result=admin.post('/api/v1/cashier-commissions/rules',json={'cashier_id':uid,'effective_date':str(DAY),'percentage':0,'product_ids':[pid],'product_rates':[{'product_id':pid,'percentage':7}]})
    assert result.status_code==201
    current=draft(admin,uid)
    assert current['expected_rule_id']==result.json()['id']
    selected=[p for p in current['rows'] if p['selected']]
    assert len(selected)==1 and selected[0]['product_id']==pid and Decimal(selected[0]['percentage'])==7
    assert all(not p['selected'] for p in current['rows'] if p['product_id']!=pid)


def test_stale_draft_cannot_replace_another_admins_changes():
    admin=login('admin@gmail.com');uid,_,_,pid=make_sale()
    loaded=draft(admin,uid)
    rule(admin,uid,'10')
    body={'cashier_id':uid,'effective_date':str(DAY),'percentage':0,'product_ids':[pid],'product_rates':[{'product_id':pid,'percentage':3}],'expected_rule_id':loaded['expected_rule_id']}
    assert admin.post('/api/v1/cashier-commissions/rules',json=body).status_code==409
    latest=draft(admin,uid);body['expected_rule_id']=latest['expected_rule_id']
    assert admin.post('/api/v1/cashier-commissions/rules',json=body).status_code==201


def test_draft_requires_admin_and_cashier_account():
    admin=login('admin@gmail.com');manager=login('manager@gmail.com');uid,_,_,_=make_sale()
    assert manager.get('/api/v1/cashier-commissions/rules/draft',params={'cashier_id':uid,'effective_date':str(DAY)}).status_code==403
    assert admin.get('/api/v1/cashier-commissions/rules/draft',params={'cashier_id':1,'effective_date':str(DAY)}).status_code==422
