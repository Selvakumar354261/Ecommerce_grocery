from types import SimpleNamespace
from app.core.security import access_for


def test_vehicle_page_is_admin_only():
    admin=access_for(SimpleNamespace(role='admin'))
    assert admin['workspace_pages'].index('vehicles')==admin['workspace_pages'].index('dashboard')+1
    assert 'vehicles.manage' in admin['permissions']
    for role in ('manager','cashier','inventory','delivery','customer'):
        access=access_for(SimpleNamespace(role=role))
        assert 'vehicles' not in access['workspace_pages']
        assert 'vehicles.manage' not in access['permissions']
