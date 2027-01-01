"""What a home delivery costs. The branch chooses the vehicle; the vehicle and the distance set the charge."""
from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy import select

from ..core.services import audit,distance_delivery_fee,get_or_404,money
from ..models import Branch,OrderEvent,VehicleType


def vehicle_charge(vehicle,branch,km):
    """None when the vehicle does not go that far. A vehicle without its own charges uses the branch charge."""
    if not vehicle.delivery_slabs:return distance_delivery_fee(branch,km)
    return next((money(Decimal(str(s['fee']))) for s in vehicle.delivery_slabs if km<=Decimal(str(s['up_to_km']))),None)


def active_vehicles(db):
    return db.scalars(select(VehicleType).where(VehicleType.active==True).order_by(VehicleType.name_key,VehicleType.id)).all()


def checkout_charge(vehicles,branch,km):
    """(lowest, highest) charge for this distance. They are equal when the vehicle makes no difference."""
    fees=[fee for fee in (vehicle_charge(v,branch,km) for v in vehicles) if fee is not None]
    if not fees:fees=[distance_delivery_fee(branch,km)]
    return min(fees),max(fees)


def order_vehicles(db,order):
    """Vehicles that can take this order, each with the charge the customer would pay."""
    branch=db.get(Branch,order.branch_id);vehicles=active_vehicles(db)
    options=[(v,vehicle_charge(v,branch,order.delivery_distance_km)) for v in vehicles]
    if order.vehicle_priced:
        options=[(v,fee) for v,fee in options if fee is not None]
        # A charge the customer already agreed to never goes up once packing has started.
        if order.status in ('preparing','ready'):options=[(v,min(fee,order.delivery_fee)) for v,fee in options]
    else:
        # The customer already knows the charge, so the vehicle does not change it.
        options=[(v,order.delivery_fee) for v,fee in options if fee is not None] or [(v,order.delivery_fee) for v in vehicles]
    return [{'id':v.id,'name':v.name,'delivery_fee':str(fee),'total':str(money(order.subtotal-order.discount+fee))} for v,fee in options]


def set_vehicle(db,order,vehicle_id):
    vehicle=get_or_404(db,VehicleType,vehicle_id)
    if not vehicle.active:raise HTTPException(409,'This vehicle type is switched off. Choose another one.')
    choice=next((x for x in order_vehicles(db,order) if x['id']==vehicle_id),None)
    if not choice:raise HTTPException(409,f'{vehicle.name} has no charge for {order.delivery_distance_km} km. Choose another vehicle.')
    order.vehicle_type_id=vehicle.id;order.vehicle_name=vehicle.name;order.delivery_fee=Decimal(choice['delivery_fee']);order.total=Decimal(choice['total'])
    return f"Delivery by {vehicle.name}. Delivery charge: ₹{choice['delivery_fee']}."


def accept_with_vehicle(db,order,vehicle_id):
    if vehicle_id is not None:return set_vehicle(db,order,vehicle_id)
    if order_vehicles(db,order):raise HTTPException(422,'Choose the vehicle for this delivery.')
    # Every vehicle was switched off or shortened after the customer ordered: the branch charge applies.
    if order.vehicle_priced:
        order.vehicle_priced=False;order.delivery_fee=distance_delivery_fee(db.get(Branch,order.branch_id),order.delivery_distance_km)
        order.total=money(order.subtotal-order.discount+order.delivery_fee)
        return f'Delivery charge: ₹{order.delivery_fee}.'
    return ''


def change_vehicle(db,user,order,vehicle_id):
    if order.method!='delivery' or order.status not in ('confirmed','preparing','ready'):raise HTTPException(409,'The vehicle can be changed after accepting the order and before it leaves.')
    if order.payment_status=='paid':raise HTTPException(409,'Payment is already recorded, so the delivery charge cannot change.')
    if order.vehicle_type_id==vehicle_id:return
    note=set_vehicle(db,order,vehicle_id)
    db.add(OrderEvent(order_id=order.id,status='vehicle_changed',actor_id=user.id,note=note))
    audit(db,user,'order.vehicle',order.id,vehicle_type_id=vehicle_id,delivery_fee=str(order.delivery_fee))
