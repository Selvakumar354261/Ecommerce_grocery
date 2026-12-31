from sqlalchemy import func,select
from app.core.db import SessionLocal
from app.models import User
from app.models.commission_models import CashierCommissionRule
from conftest import login
from test_cashier_commissions import DAY,make_sale,rule


def add_cashier(email,branch=1,active=True):
    with SessionLocal.begin() as db:
        user=User(name='CASHIER '+email,email=email,role='cashier',branch_id=branch,active=active);db.add(user);db.flush();return user.id


def preview(client,branch=None):
    response=client.get('/api/v1/cashier-commissions/rules/batch-draft',params={'effective_date':str(DAY),**({'branch_id':branch} if branch else {})})
    assert response.status_code==200,response.text
    return response.json()


def batch(client,draft,pid,percentage='3'):
    return client.post('/api/v1/cashier-commissions/rules/batch',json={'branch_id':draft['branch_id'],'effective_date':str(DAY),'fingerprint':draft['fingerprint'],'product_rates':[{'product_id':pid,'percentage':percentage}]})


def test_all_cashiers_updates_chosen_product_preserving_other_rates_and_inactive_users():
    admin=login('admin@gmail.com');first,_,_,pid=make_sale()
    second=add_cashier('second@example.test',branch=2);inactive=add_cashier('inactive@example.test',active=False)
    rule(admin,first,'5');rule(admin,second,'8');rule(admin,inactive,'15')
    draft=preview(admin)
    assert draft['target_count']==2
    row=next(p for p in draft['rows'] if p['product_id']==pid)
    assert row['mixed'] and not row['selected']
    response=batch(admin,draft,pid)
    assert response.status_code==201,response.text
    assert response.json()['cashiers_updated']==2
    with SessionLocal() as db:
        for uid,default in ((first,5),(second,8),(inactive,15)):
            latest=db.scalar(select(CashierCommissionRule).where(CashierCommissionRule.cashier_id==uid).order_by(CashierCommissionRule.id.desc()))
            assert latest.percentage==default and latest.product_ids==[]
            assert latest.product_rates==([] if uid==inactive else [{'product_id':pid,'percentage':'3'}])


def test_all_cashiers_respects_branch_and_rejects_changed_target_membership():
    admin=login('admin@gmail.com');first,_,_,pid=make_sale();outside=add_cashier('outside@example.test',branch=2)
    draft=preview(admin,1);assert draft['target_count']==1
    add_cashier('new@example.test',branch=1)
    assert batch(admin,draft,pid).status_code==409
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(CashierCommissionRule))==0
    fresh=preview(admin,1);assert batch(admin,fresh,pid).status_code==201
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(CashierCommissionRule))==2
        assert db.scalar(select(func.count()).select_from(CashierCommissionRule).where(CashierCommissionRule.cashier_id==outside))==0


def test_stale_or_invalid_batch_has_no_partial_updates_and_manager_is_denied():
    admin=login('admin@gmail.com');manager=login('manager@gmail.com');uid,_,_,pid=make_sale();add_cashier('other@example.test')
    draft=preview(admin);rule(admin,uid,'10')
    assert batch(admin,draft,pid).status_code==409
    current=preview(admin)
    assert batch(admin,current,999999).status_code==422
    assert batch(admin,current,pid,'101').status_code==422
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(CashierCommissionRule))==1
    assert manager.get('/api/v1/cashier-commissions/rules/batch-draft',params={'effective_date':str(DAY)}).status_code==403
    assert batch(manager,current,pid).status_code==403
