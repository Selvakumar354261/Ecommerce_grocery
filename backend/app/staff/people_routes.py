"""Branches, staff accounts and passwords."""
import re
from ..core.common import *

router=APIRouter()

GSTIN_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

def clean_gstin(value):
    """The last character is a check digit, so a mistyped number is caught."""
    value = ''.join(value.split()).upper()
    if not value: return ''
    if not re.fullmatch(r'[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]', value):
        raise HTTPException(422, 'Enter the 15-character GSTIN, for example 33ABCDE1234F1Z5.')
    products = [GSTIN_DIGITS.index(c) * (1 + i % 2) for i, c in enumerate(value[:14])]
    if GSTIN_DIGITS[-sum(p // 36 + p % 36 for p in products) % 36] != value[14]:
        raise HTTPException(422, 'This GSTIN has a typing mistake. Check it against your GST certificate.')
    return value

@router.post(prefix+'/admin/branches')
def branch_create(data:BranchIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));data.gstin=clean_gstin(data.gstin);values=data.model_dump(exclude={'stock_location_name'});values['delivery_slabs']=data.model_dump(mode='json')['delivery_slabs'];b=Branch(**values);db.add(b);db.flush()
    save_location(db,user,b,data.stock_location_name)
    for v in db.scalars(select(Variant)).all():db.add(Stock(branch_id=b.id,variant_id=v.id,on_hand=0,reserved=0,damaged=0))
    audit(db,user,'branch.create',b.id)
    return row(b)

@router.put(prefix+'/admin/branches/{ident}')
def branch_update(ident:int,data:BranchIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));b=get_or_404(db,Branch,ident,True)
    if 'gstin' in data.model_fields_set:data.gstin=clean_gstin(data.gstin)
    values=data.model_dump(exclude={'stock_location_name'});values['delivery_slabs']=data.model_dump(mode='json')['delivery_slabs']
    for kept in ('delivery_fee','delivery_slabs','gstin'):
        if kept not in data.model_fields_set:values.pop(kept,None)
    effective_slabs=values.get('delivery_slabs',b.delivery_slabs)
    if effective_slabs and Decimal(str(effective_slabs[-1]['up_to_km']))!=data.radius_km:
        raise HTTPException(422,'This branch has charges by distance. Change its delivery radius together with them in Vehicles.')
    for k,v in values.items():setattr(b,k,v)
    save_location(db,user,b,data.stock_location_name)
    audit(db,user,'branch.update',ident)
    return row(b)

@router.get(prefix+'/admin/users')
def users(branch_id:int|None=Query(default=None,gt=0),user:User=UserDep,db:DBSession=DB,paging:PageQuery=Paging):
    require(user,('admin',))
    query=select(User).where(User.role!='customer')
    if branch_id is not None:
        get_or_404(db,Branch,branch_id)
        query=query.where(User.branch_id==branch_id)
    return paging.result([user_view(u) for u in db.scalars(paging.query(db,query.order_by(User.id))).all()])

@router.post(prefix+'/admin/users')
def staff_create(data:StaffIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));get_or_404(db,Branch,data.branch_id)
    u=User(name=data.name,email=data.email.strip().lower(),password_hash=hash_password(data.password),role=data.role,branch_id=data.branch_id)
    db.add(u);db.flush();audit(db,user,'staff.create',u.id)
    return user_view(u)

@router.put(prefix+'/admin/users/{ident}')
def staff_update(ident:int,data:StaffUpdateIn,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',));u=get_or_404(db,User,ident,True)
    if u.role in ('admin','customer'):raise HTTPException(409,'Only manager, cashier, inventory, and delivery accounts can be edited here.')
    get_or_404(db,Branch,data.branch_id)
    email=data.email.strip().lower()
    if '@' not in email or '.' not in email.split('@')[-1]:raise HTTPException(422,'Enter a valid email address.')
    if db.scalar(select(User).where(User.email==email,User.id!=u.id)):raise HTTPException(409,'This email address is already used by another account.')
    before={'name':u.name,'email':u.email,'role':u.role,'branch_id':u.branch_id}
    u.name=data.name.strip();u.email=email;u.role=data.role;u.branch_id=data.branch_id
    password_changed=data.password is not None
    if password_changed:
        u.password_hash=hash_password(data.password)
        db.execute(delete(Session).where(Session.user_id==u.id))
    audit(db,user,'staff.credentials.update',u.id,before=before,after={'name':u.name,'email':u.email,'role':u.role,'branch_id':u.branch_id},password_changed=password_changed)
    return user_view(u)

@router.put(prefix+'/admin/password')
def admin_password_change(data:PasswordChangeIn,request:Request,user:User=UserDep,db:DBSession=DB):
    require(user,('admin',))
    if not user.password_hash or not verify_password(data.current_password,user.password_hash):raise HTTPException(422,'Current password is incorrect.')
    if verify_password(data.new_password,user.password_hash):raise HTTPException(422,'New password must be different from the current password.')
    user.password_hash=hash_password(data.new_password)
    current_token=token_hash(request.cookies.get('grocery_session',''))
    db.execute(delete(Session).where(Session.user_id==user.id,Session.token_hash!=current_token))
    audit(db,user,'admin.password.change',user.id)
    return {'ok':True}
