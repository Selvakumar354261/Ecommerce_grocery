from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy import select
from ..models import User,CustomerCart
from ..core.services import lines
from ..core.schemas import LineIn

def locked_cart(db,user):
    db.scalar(select(User).where(User.id==user.id).with_for_update())
    cart=db.get(CustomerCart,user.id,populate_existing=True)
    if not cart:
        cart=CustomerCart(user_id=user.id,items=[],version=0);db.add(cart);db.flush()
    return cart

def view(cart):return {'items':cart.items,'version':cart.version}

def replace_cart(db,user,data):
    cart=locked_cart(db,user)
    if cart.version!=data.version:raise HTTPException(409,'Your basket changed on another device. Reload it before editing.')
    lines(db,data.items)
    cart.items=[line.model_dump(mode='json') for line in data.items];cart.version+=1
    return view(cart)

def merge_cart(db,user,data):
    cart=locked_cart(db,user)
    merged={item['variant_id']:Decimal(str(item['quantity'])) for item in cart.items}
    # Merge conservatively: keep the larger quantity, rather than double-counting
    # a browser basket that may already have been saved to this account.
    for item in data.items:merged[item.variant_id]=max(merged.get(item.variant_id,Decimal(0)),item.quantity)
    if len(merged)>100:raise HTTPException(422,'Your basket can contain up to 100 selling options.')
    items=[LineIn(variant_id=ident,quantity=qty) for ident,qty in merged.items()]
    lines(db,items)
    cart.items=[item.model_dump(mode='json') for item in items];cart.version+=1
    return view(cart)
