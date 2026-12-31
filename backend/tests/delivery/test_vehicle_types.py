from fastapi.testclient import TestClient
from app.main import app
from conftest import login


def test_vehicle_types_create_edit_and_reactivate_without_duplicates():
    client=login('admin@gmail.com')
    response=client.post('/api/v1/admin/vehicle-types',json={'name':'  2   wheeler  '})
    assert response.status_code==201,response.text
    item=response.json();assert item['name']=='2 wheeler' and item['active']
    assert 'name_key' not in item
    assert client.post('/api/v1/admin/vehicle-types',json={'name':'2 WHEELER'}).status_code==409
    changed=client.put(f"/api/v1/admin/vehicle-types/{item['id']}",json={'name':'Two wheeler','active':False})
    assert changed.status_code==200 and changed.json()['active'] is False
    assert client.post('/api/v1/admin/vehicle-types',json={'name':'two wheeler'}).status_code==409
    assert client.put(f"/api/v1/admin/vehicle-types/{item['id']}",json={'name':'Two wheeler','active':True}).status_code==200
    assert len(client.get('/api/v1/admin/vehicle-types').json())==1
    assert client.put('/api/v1/admin/vehicle-types/999999',json={'name':'Other type'}).status_code==404


def test_vehicle_type_validation_and_rename_collision():
    client=login('admin@gmail.com')
    for name in ('',' ','A','X'*81,'\x00bad'):
        assert client.post('/api/v1/admin/vehicle-types',json={'name':name}).status_code==422
    first=client.post('/api/v1/admin/vehicle-types',json={'name':'2 wheeler'}).json()
    client.post('/api/v1/admin/vehicle-types',json={'name':'4 wheeler'})
    assert client.put(f"/api/v1/admin/vehicle-types/{first['id']}",json={'name':'4 WHEELER'}).status_code==409
    assert len(client.get('/api/v1/admin/vehicle-types').json())==2


def test_vehicle_type_endpoints_are_admin_only():
    guest=TestClient(app)
    assert guest.get('/api/v1/admin/vehicle-types').status_code==401
    manager=login('manager@gmail.com')
    assert manager.get('/api/v1/admin/vehicle-types').status_code==403
    assert manager.post('/api/v1/admin/vehicle-types',json={'name':'Truck'}).status_code==403
    assert manager.put('/api/v1/admin/vehicle-types/1',json={'name':'Truck'}).status_code==403
