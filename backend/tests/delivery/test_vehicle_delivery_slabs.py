from conftest import login
from decimal import Decimal
from test_delivery_slabs import branch_data


def test_vehicle_types_keep_separate_validated_distance_slabs():
    client=login('admin@gmail.com')
    slabs=[{'up_to_km':'10','fee':'30'},{'up_to_km':'20','fee':'60'}]
    first=client.post('/api/v1/admin/vehicle-types',json={'name':'2 wheeler','delivery_slabs':slabs})
    assert first.status_code==201,first.text
    second=client.post('/api/v1/admin/vehicle-types',json={'name':'4 wheeler','delivery_slabs':[{'up_to_km':'20','fee':'200'}]})
    assert second.status_code==201,second.text
    assert first.json()['delivery_slabs'][1]['fee']=='60'
    assert second.json()['delivery_slabs'][0]['fee']=='200'
    # Older clients editing a name must not accidentally clear saved slabs.
    renamed=client.put(f"/api/v1/admin/vehicle-types/{first.json()['id']}",json={'name':'Two wheeler'})
    assert renamed.json()['delivery_slabs']==first.json()['delivery_slabs']
    for invalid in ([{'up_to_km':0,'fee':10}],list(reversed(slabs)),[{'up_to_km':10,'fee':-1}],slabs[:1]*2):
        assert client.post('/api/v1/admin/vehicle-types',json={'name':'Invalid type','delivery_slabs':invalid}).status_code==422


def test_relocated_branch_pricing_and_branch_edit_preserve_existing_rates():
    client=login('admin@gmail.com')
    assert client.put('/api/v1/admin/branches/1',json=branch_data()).status_code==200
    listed=client.get('/api/v1/admin/vehicle-types/branch-pricing')
    assert listed.status_code==200
    current=next(b for b in listed.json() if b['id']==1)
    assert current['delivery_slabs'][1]['fee']=='60'
    slabs=[{'up_to_km':'10','fee':'40'},{'up_to_km':'20','fee':'80'}]
    updated=client.put('/api/v1/admin/vehicle-types/branch-pricing/1',json={'delivery_fee':'100','delivery_slabs':slabs})
    assert updated.status_code==200,updated.text
    branch=branch_data();branch.pop('delivery_fee');branch.pop('delivery_slabs');branch['name']='Renamed branch'
    saved=client.put('/api/v1/admin/branches/1',json=branch)
    assert saved.status_code==200,saved.text
    assert saved.json()['delivery_slabs']==slabs
    assert Decimal(saved.json()['delivery_fee'])==100
    invalid=client.put('/api/v1/admin/vehicle-types/branch-pricing/1',json={'delivery_fee':0,'delivery_slabs':slabs[:1]})
    assert invalid.status_code==422
    assert client.put('/api/v1/admin/branches/1',json={**branch,'radius_km':30}).status_code==422


def test_branch_pricing_configuration_remains_admin_only():
    manager=login('manager@gmail.com')
    assert manager.get('/api/v1/admin/vehicle-types/branch-pricing').status_code==403
    assert manager.put('/api/v1/admin/vehicle-types/branch-pricing/1',json={'delivery_fee':1,'delivery_slabs':[]}).status_code==403
