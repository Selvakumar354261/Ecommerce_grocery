"""The GSTIN an admin enters for a branch, and where it is shown."""
from conftest import login
from test_delivery_slabs import branch_data
from test_online_orders import place
from test_saved_addresses import customer

URL='/api/v1/admin/branches/1'


def test_gstin_is_checked_kept_and_shown_on_orders():
    admin=login();save=lambda **more:admin.put(URL,json={**branch_data(),**more})
    assert save(gstin=' 27aapfu0939f1zv ').json()['gstin']=='27AAPFU0939F1ZV'
    for wrong in ('27AAPFU0939F1ZW','27AAPFU0939F1Z','ABCDEFGHIJKLMNO'):
        r=save(gstin=wrong);assert r.status_code==422 and 'GSTIN' in r.json()['detail'],wrong
    assert save().json()['gstin']=='27AAPFU0939F1ZV','an older screen that does not send it must not clear it'
    shopper=customer('9876543210');order=place(shopper,'gst').json()['id']
    assert shopper.get(f'/api/v1/orders/{order}').json()['branch_gstin']=='27AAPFU0939F1ZV'
    assert save(gstin='').json()['gstin']==''
    assert login('manager@gmail.com').put(URL,json=branch_data()).status_code==403
