"""Public catalogue, customer addresses, basket and checkout."""
from ..core.common import *
from ..catalogue.product_images import images_of

router=APIRouter()

@router.get(prefix+'/catalogue')
def catalogue(db:DBSession=DB):
    products=db.scalars(select(Product).where(Product.active==True).order_by(Product.id)).all()
    maximums=dict(db.execute(select(Stock.variant_id,func.max(Stock.on_hand-Stock.reserved-Stock.damaged)).join(Branch,Branch.id==Stock.branch_id).where(Branch.active==True,Branch.accepting_orders==True).group_by(Stock.variant_id)).all())
    options={}
    for variant in db.scalars(select(Variant).join(Product,Product.id==Variant.product_id).where(Product.active==True,Variant.active==True).order_by(Variant.id)).all():
        options.setdefault(variant.product_id,[]).append({**row(variant,('cost_price','wholesale_price','wholesale_price_slabs')),'available_somewhere':maximums.get(variant.id) or 0})
    images=images_of(db)
    return [{**row(product),'code':product_code(product),'images':images.get(product.id,[]),'variants':options.get(product.id,[])} for product in products]

@router.get(prefix+'/units')
def selling_units(db:DBSession=DB):
    return unit_catalogue(db)

@router.post(prefix+'/catalogue/quote')
def retail_price_quote(data:CartIn,db:DBSession=DB):
    checked=lines(db,data.items)
    return {'subtotal':str(sum((x['line_total'] for x in checked),Decimal(0))),
        'items':[{'variant_id':x['variant_id'],'quantity':str(x['quantity']),'price':str(x['price']),'line_total':str(x['line_total'])} for x in checked]}

@router.get(prefix+'/branches')
def branches(db:DBSession=DB):
    return [row(b) for b in db.scalars(select(Branch).where(Branch.active==True).order_by(Branch.id)).all()]

@router.post(prefix+'/checkout/branches')
def checkout_branches(data:EligibilityIn,request:Request,db:DBSession=DB):
    try:user=current_user(request,db)
    except HTTPException as error:
        if error.status_code!=401:raise
        user=None
    return eligibility(db,data,user)

@router.get(prefix+'/customer/addresses')
def saved_addresses(user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    return [row(a) for a in db.scalars(select(CustomerAddress).where(CustomerAddress.user_id==user.id).order_by(CustomerAddress.id)).all()]

@router.post(prefix+'/customer/addresses',status_code=201)
def save_address(data:CustomerAddressIn,user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    db.scalar(select(User).where(User.id==user.id).with_for_update())
    if db.scalar(select(func.count()).select_from(CustomerAddress).where(CustomerAddress.user_id==user.id))>=20:
        raise HTTPException(422,'You can save up to 20 addresses. Remove an unused address first.')
    address=CustomerAddress(user_id=user.id,**data.model_dump());db.add(address);db.flush()
    return row(address)

@router.put(prefix+'/customer/addresses/{ident}')
def update_address(ident:int,data:CustomerAddressIn,user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    address=db.scalar(select(CustomerAddress).where(CustomerAddress.id==ident,CustomerAddress.user_id==user.id).with_for_update())
    if not address:raise HTTPException(404,'Saved address not found.')
    for key,value in data.model_dump().items():setattr(address,key,value)
    return row(address)

@router.delete(prefix+'/customer/addresses/{ident}')
def delete_address(ident:int,user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    address=db.scalar(select(CustomerAddress).where(CustomerAddress.id==ident,CustomerAddress.user_id==user.id).with_for_update())
    if not address:raise HTTPException(404,'Saved address not found.')
    db.delete(address)
    return {'ok':True}

@router.get(prefix+'/cart')
def customer_cart(user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    from .carts import view
    cart=db.get(CustomerCart,user.id)
    return view(cart) if cart else {'items':[],'version':0}

@router.put(prefix+'/cart')
def update_customer_cart(data:SavedCartIn,user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    from .carts import replace_cart
    return replace_cart(db,user,data)

@router.post(prefix+'/cart/merge')
def merge_customer_cart(data:CartMergeIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    require(user,('customer',))
    from .carts import merge_cart
    return idempotent(db,user,'cart.merge',idempotency_key,data.model_dump(mode='json'),lambda:merge_cart(db,user,data))

@router.get(prefix+'/checkout/defaults')
def checkout_defaults(user:User=UserDep,db:DBSession=DB):
    require(user,('customer',))
    previous=db.scalar(select(Order).where(Order.user_id==user.id,Order.method=='delivery',Order.address!='').order_by(Order.id.desc()).limit(1))
    return {'phone':user.phone or (previous.phone if previous else ''),'address':previous.address if previous else ''}

@router.post(prefix+'/orders',status_code=201)
def place_order(data:OrderIn,user:User=UserDep,db:DBSession=DB,idempotency_key:str|None=Header(default=None)):
    require(user,('customer',))
    return idempotent(db,user,'order.create',idempotency_key,data.model_dump(mode='json'),lambda:create_order(db,user,data))
