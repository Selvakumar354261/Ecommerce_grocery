"""Admin-controlled vehicle type catalogue. Shared across branches."""
import unicodedata
from decimal import Decimal
from fastapi import APIRouter,Depends,HTTPException,Query
from pydantic import BaseModel,ConfigDict,Field,model_validator
from sqlalchemy import select,text
from ..core.db import database
from ..models import VehicleType,Branch
from ..core.schemas import DeliverySlabIn
from ..core.security import current_user,require
from ..core.services import audit,get_or_404

router=APIRouter(prefix='/api/v1/admin/vehicle-types',tags=['Vehicle management'])


class VehicleTypeIn(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    name:str=Field(min_length=2,max_length=80)
    active:bool|None=None
    delivery_slabs:list[DeliverySlabIn]|None=Field(default=None,max_length=30)

    @model_validator(mode='after')
    def normalize(self):
        self.name=' '.join(unicodedata.normalize('NFKC',self.name).split())
        if not 2<=len(self.name)<=80 or any(unicodedata.category(c).startswith('C') for c in self.name):
            raise ValueError('Enter a vehicle type name with 2–80 visible characters.')
        validate_limits(self.delivery_slabs or [])
        return self


def validate_limits(slabs):
    previous=Decimal(0)
    for slab in slabs:
        if slab.up_to_km<=previous:raise ValueError('Distance limits must be unique and entered in increasing order.')
        previous=slab.up_to_km


class BranchPricingIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    radius_km:Decimal|None=Field(default=None,gt=0,le=500,max_digits=5,decimal_places=2)
    delivery_fee:Decimal=Field(ge=0,le=10000,max_digits=7,decimal_places=2)
    delivery_slabs:list[DeliverySlabIn]=Field(default_factory=list,max_length=30)

    @model_validator(mode='after')
    def limits(self):validate_limits(self.delivery_slabs);return self


def admin(user=Depends(current_user)):
    require(user,('admin',));return user


def view(vehicle_type):
    return {'id':vehicle_type.id,'name':vehicle_type.name,'active':vehicle_type.active,'created_at':vehicle_type.created_at,'delivery_slabs':vehicle_type.delivery_slabs}


@router.get('')
def list_types(user=Depends(admin),db=Depends(database)):
    return [view(t) for t in db.scalars(select(VehicleType).order_by(VehicleType.name_key,VehicleType.id)).all()]


@router.get('/branch-pricing')
def branch_pricing(branch_id:int|None=Query(default=None,gt=0),user=Depends(admin),db=Depends(database)):
    query=select(Branch)
    if branch_id is not None:
        get_or_404(db,Branch,branch_id);query=query.where(Branch.id==branch_id)
    return [{'id':b.id,'name':b.name,'radius_km':str(b.radius_km),'delivery_fee':str(b.delivery_fee),'delivery_slabs':b.delivery_slabs} for b in db.scalars(query.order_by(Branch.name,Branch.id)).all()]


@router.put('/branch-pricing/{ident}')
def update_branch_pricing(ident:int,data:BranchPricingIn,user=Depends(admin),db=Depends(database)):
    branch=get_or_404(db,Branch,ident,True)
    radius=data.radius_km or branch.radius_km
    if data.delivery_slabs and data.delivery_slabs[-1].up_to_km!=radius:
        raise HTTPException(422,'The final distance limit must equal the branch delivery radius.')
    branch.radius_km=radius;branch.delivery_fee=data.delivery_fee
    branch.delivery_slabs=data.model_dump(mode='json')['delivery_slabs']
    audit(db,user,'branch.delivery_pricing',branch.id,radius_km=str(radius),delivery_fee=str(branch.delivery_fee),delivery_slabs=branch.delivery_slabs)
    return {'id':branch.id,'radius_km':str(branch.radius_km),'delivery_fee':str(branch.delivery_fee),'delivery_slabs':branch.delivery_slabs}


def save_type(db,user,data,ident=None):
    db.execute(text('SELECT pg_advisory_xact_lock(250029)'))
    existing=get_or_404(db,VehicleType,ident,True) if ident is not None else None
    key=data.name.casefold()
    duplicate=db.scalar(select(VehicleType.id).where(VehicleType.name_key==key,VehicleType.id!=ident)) if ident is not None else db.scalar(select(VehicleType.id).where(VehicleType.name_key==key))
    if duplicate is not None:raise HTTPException(409,'This vehicle type already exists. Edit or reactivate the existing type instead.')
    if existing:
        existing.name=data.name;existing.name_key=key
        if data.active is not None:existing.active=data.active
    else:
        existing=VehicleType(name=data.name,name_key=key,active=data.active is not False);db.add(existing)
    if data.delivery_slabs is not None:existing.delivery_slabs=data.model_dump(mode='json')['delivery_slabs']
    db.flush();audit(db,user,'vehicle_type.update' if ident is not None else 'vehicle_type.create',existing.id,name=existing.name,active=existing.active)
    return view(existing)


@router.post('',status_code=201)
def create_type(data:VehicleTypeIn,user=Depends(admin),db=Depends(database)):
    return save_type(db,user,data)


@router.put('/{ident}')
def update_type(ident:int,data:VehicleTypeIn,user=Depends(admin),db=Depends(database)):
    return save_type(db,user,data,ident)
