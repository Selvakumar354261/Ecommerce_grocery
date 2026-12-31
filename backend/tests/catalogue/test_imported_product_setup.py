from sqlalchemy import func,select
from app.core.db import SessionLocal
from app.models import Product,Variant,Stock
from app.models.master_models import MasterCompany,MasterUnit,MasterStockItem
from conftest import login


def pending_product():
    with SessionLocal.begin() as db:
        company=MasterCompany(source_key='CHINNU-NATIVE',name='CHINNU');db.add(company);db.flush()
        unit=MasterUnit(company_id=company.id,source_guid='unit-bag',symbol='bag',decimal_places=2);db.add(unit)
        product=Product(name='5 Kg SS Ponnuchami',category='05 Kg Rice Bag',active=False);db.add(product);db.flush()
        item=MasterStockItem(company_id=company.id,source_guid='imported-rice',name=product.name,base_unit_id=unit.id,
            aliases=['Original Rice'],source_attributes={'product_id':product.id,'review_required':True,'tally_xml':'original source'})
        db.add(item);db.flush();return product.id,item.id


def test_empty_imported_product_gets_unit_draft_and_preserves_original_item_on_save():
    client=login('admin@gmail.com');pid,item_id=pending_product()
    draft=client.get(f'/api/v1/admin/products/{pid}/selling-draft')
    assert draft.status_code==200,draft.text
    data=draft.json();assert data['unit']=='bag' and data['price']==''
    assert data['details']['aliases']==['Original Rice']
    with SessionLocal() as db:assert db.scalar(select(func.count()).select_from(Variant).where(Variant.product_id==pid))==0
    payload={'name':'5 Kg SS Ponnuchami','category':'05 Kg Rice Bag','variants':[{**data,'price':'350','wholesale_price':'320'}]}
    response=client.put(f'/api/v1/admin/products/{pid}',json=payload)
    assert response.status_code==200,response.text
    with SessionLocal() as db:
        item=db.get(MasterStockItem,item_id)
        assert item.variant_id is not None
        assert item.source_attributes['tally_xml']=='original source'
        assert item.source_attributes['review_required'] is False
        assert item.aliases==['Original Rice']
        assert db.get(Product,pid).active
        assert db.scalar(select(func.count()).select_from(MasterStockItem))==1
        assert all(s.on_hand==0 for s in db.scalars(select(Stock).where(Stock.variant_id==item.variant_id)))
    assert client.get(f'/api/v1/admin/products/{pid}/selling-draft').status_code==409


def test_invalid_price_does_not_activate_or_link_imported_product():
    client=login('admin@gmail.com');pid,item_id=pending_product()
    data=client.get(f'/api/v1/admin/products/{pid}/selling-draft').json()
    response=client.put(f'/api/v1/admin/products/{pid}',json={'name':'5 Kg SS Ponnuchami','category':'05 Kg Rice Bag','variants':[{**data,'price':'0'}]})
    assert response.status_code==422
    with SessionLocal() as db:
        assert db.get(MasterStockItem,item_id).variant_id is None
        assert not db.get(Product,pid).active
