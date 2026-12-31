from sqlalchemy import select
from app.core.db import SessionLocal
from app.models import Product
from conftest import login


def test_admin_groups_count_all_products_and_filter_exact_category():
    client=login('admin@gmail.com')
    with SessionLocal.begin() as db:
        db.add_all([Product(name='5kg Akc Rice',category='05 Kg Rice Bag',active=True),Product(name='5kg Jodipura',category='05 Kg Rice Bag',active=False),Product(name='10kg Akc Rice',category='10 Kg Rice Bag',active=True)])
    response=client.get('/api/v1/admin/product-groups')
    assert response.status_code==200
    assert next(g for g in response.json() if g['name']=='05 Kg Rice Bag')['product_count']==2
    products=client.get('/api/v1/admin/products',params={'category':'05 Kg Rice Bag'}).json()
    assert {p['name'] for p in products}=={'5kg Akc Rice','5kg Jodipura'}
    assert len(client.get('/api/v1/admin/products',params={'category':'05 Kg Rice Bag','search':'jodipura'}).json())==1
    assert client.get('/api/v1/admin/products',params={'category':'05 Kg Rice Bag','search':'%'}).json()==[]


def test_stock_group_management_is_admin_only():
    client=login('manager@gmail.com')
    assert client.get('/api/v1/admin/product-groups').status_code==403
    assert client.get('/api/v1/admin/products').status_code==403
