from decimal import Decimal
from conftest import login
from test_cashier_commissions import make_sale,report,confirm,DAY


def test_product_specific_rates_all_variants_and_immutable_confirmed_day():
    admin=login('admin@gmail.com');uid,_,_,rice=make_sale(amount='1000',variant_id=1)
    _,_,_,oil=make_sale(amount='200',variant_id=4,cashier_id=uid)
    make_sale(amount='50',variant_id=2,cashier_id=uid)
    make_sale(amount='100',variant_id=6,cashier_id=uid)
    data={'cashier_id':uid,'effective_date':str(DAY),'percentage':'0','product_ids':[rice,oil],
        'product_rates':[{'product_id':rice,'percentage':'5'},{'product_id':oil,'percentage':'10'}]}
    created=admin.post('/api/v1/cashier-commissions/rules',json=data)
    assert created.status_code==201,created.text
    row=report(admin)[0]
    assert row['rate_mode']=='per_product'
    assert Decimal(row['gross_sales'])==1350 and Decimal(row['eligible_sales'])==1250
    assert Decimal(row['commission'])==Decimal('72.50')
    rates={p['product_id']:Decimal(p['percentage']) for p in row['lines']}
    assert rates[rice]==5 and rates[oil]==10
    config=admin.get('/api/v1/cashier-commissions/configuration').json()
    assert all(p['product_name'] for p in config['rules'][0]['product_rates'])
    assert confirm(admin,row).status_code==200
    data['product_rates'][0]['percentage']='20'
    assert admin.post('/api/v1/cashier-commissions/rules',json=data).status_code==201
    assert Decimal(report(admin)[0]['commission'])==Decimal('72.50')


def test_per_product_validation_and_stale_review():
    admin=login('admin@gmail.com');uid,_,_,pid=make_sale()
    data={'cashier_id':uid,'effective_date':str(DAY),'percentage':0,'product_ids':[pid],
        'product_rates':[{'product_id':pid,'percentage':3}]}
    assert admin.post('/api/v1/cashier-commissions/rules',json=data).status_code==201
    old=report(admin)[0]
    for invalid in ([{'product_id':pid,'percentage':101}],[{'product_id':pid,'percentage':-1}],data['product_rates']*2,[{'product_id':999999,'percentage':3}]):
        assert admin.post('/api/v1/cashier-commissions/rules',json={**data,'product_rates':invalid}).status_code==422
    data['product_rates'][0]['percentage']=4
    assert admin.post('/api/v1/cashier-commissions/rules',json=data).status_code==201
    assert confirm(admin,old).status_code==409
    assert Decimal(report(admin)[0]['commission'])==40


def test_api_default_rate_with_explicit_product_override():
    admin=login('admin@gmail.com');uid,_,_,rice=make_sale(amount='1000')
    make_sale(amount='200',variant_id=4,cashier_id=uid)
    data={'cashier_id':uid,'effective_date':str(DAY),'percentage':'2','product_ids':[],
        'product_rates':[{'product_id':rice,'percentage':'5'}]}
    assert admin.post('/api/v1/cashier-commissions/rules',json=data).status_code==201
    assert Decimal(report(admin)[0]['commission'])==54
