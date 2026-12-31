"""Units a shop adds for itself, next to the standard ones every installation starts with.

A unit is never deleted, only taken off the list: old products may still point at it.
"""
import re
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import func, select

from ..core.db import database
from ..models.master_models import MasterUnit
from ..models import Variant
from .native_details import company, lock
from ..core.security import current_user, require
from ..core.services import audit
from .units import BUILTINS, OWN, PRODUCT_UNITS, TALLY_UNITS, is_own, native_units, unit_catalogue

router=APIRouter(prefix='/api/v1/admin/units',tags=['Units'])


class UnitIn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    symbol:Annotated[str,StringConstraints(strip_whitespace=True,min_length=1,max_length=20)]
    name:Annotated[str,StringConstraints(strip_whitespace=True,min_length=2,max_length=60)]
    # Stock is kept to three decimal places.
    decimal_places:int=Field(ge=0,le=3)

    @field_validator('symbol','name',mode='before')
    @classmethod
    def plain(cls,value):
        return re.sub(r'\s+',' ',value) if isinstance(value,str) else value

    @field_validator('symbol','name')
    @classmethod
    def readable(cls,value):
        if not value.isprintable() or not any(c.isalpha() for c in value):raise ValueError('Use letters, for example tray.')
        return value


def admin(user=Depends(current_user)):
    require(user,('admin',))
    return user


def used(db):
    return dict(db.execute(select(Variant.unit,func.count(func.distinct(Variant.product_id))).group_by(Variant.unit)).all())


def listing(db):
    counts=used(db);units={u.symbol:u for u in native_units(db)}
    return [{**u,'id':units[u['symbol']].id,'own':is_own(units[u['symbol']]),'products':counts.get(u['symbol'],0)} for u in unit_catalogue(db)]


def refuse_twins(db,data,ident=None):
    for unit in listing(db):
        if unit['id']==ident:continue
        if unit['symbol'].lower()==data.symbol.lower():raise HTTPException(422,f'"{unit["symbol"]}" is already in the list ({unit["name"]}).')
        if data.name.lower() in (unit['name'].lower(),unit['symbol'].lower()) or data.symbol.lower()==unit['name'].lower():
            raise HTTPException(422,f'{unit["name"]} is already in the list. Its short name is "{unit["symbol"]}".')
    if data.symbol.lower() in {s.lower() for s in TALLY_UNITS-PRODUCT_UNITS}:raise HTTPException(422,f'"{data.symbol}" is kept for time and points. Choose another short name.')


def old_rule(data):
    """pack, piece and litre are known from before, so their spelling and quantity rule are fixed."""
    symbol=data.symbol.lower()
    if symbol in BUILTINS:data.symbol,data.decimal_places=symbol,BUILTINS[symbol][1]


def find(db,ident):
    unit=next((u for u in native_units(db) if u.id==ident),None)
    if not unit or not (unit.symbol in PRODUCT_UNITS or is_own(unit)):raise HTTPException(404,'This unit is not in the list any more.')
    return unit


@router.get('')
def units(user=Depends(admin),db=Depends(database)):
    return listing(db)


@router.post('',status_code=201)
def add(data:UnitIn,user=Depends(admin),db=Depends(database)):
    lock(db);old_rule(data);refuse_twins(db,data)
    same=[u for u in native_units(db) if u.symbol.lower()==data.symbol.lower()]
    # It may exist already as the second unit of a product, or from before it was removed.
    unit=next((u for u in same if u.symbol==data.symbol),same[0] if same else None)
    if not unit:
        unit=MasterUnit(company_id=company(db,user),source_guid=f'CHINNU-{uuid4()}',source_attributes={});db.add(unit)
    unit.symbol,unit.formal_name,unit.decimal_places=data.symbol,data.name,data.decimal_places
    unit.source_attributes={**(unit.source_attributes or {}),OWN:True}
    db.flush();audit(db,user,'unit.add',f'{unit.id}: {unit.symbol}')
    return next(u for u in listing(db) if u['id']==unit.id)


@router.put('/{ident}')
def change(ident:int,data:UnitIn,user=Depends(admin),db=Depends(database)):
    lock(db);unit=find(db,ident)
    if is_own(unit):old_rule(data)
    refuse_twins(db,data,ident)
    if (data.symbol,data.decimal_places)!=(unit.symbol,next(u for u in unit_catalogue(db) if u['symbol']==unit.symbol)['decimal_places']):
        if not is_own(unit):raise HTTPException(422,'Only the full name of a standard unit can be changed.')
        if used(db).get(unit.symbol):raise HTTPException(409,f'Products are already sold by the {unit.symbol}, so only its full name can be changed.')
        if any(u.id!=ident and u.symbol==data.symbol for u in native_units(db)):raise HTTPException(422,f'"{data.symbol}" is used for something else. Choose another short name.')
        unit.symbol,unit.decimal_places=data.symbol,data.decimal_places
    unit.formal_name=data.name
    db.flush();audit(db,user,'unit.change',f'{unit.id}: {unit.symbol}')
    return next(u for u in listing(db) if u['id']==ident)


@router.delete('/{ident}')
def remove(ident:int,user=Depends(admin),db=Depends(database)):
    lock(db);unit=find(db,ident)
    if not is_own(unit):raise HTTPException(422,'Standard units always stay in the list.')
    count=used(db).get(unit.symbol,0)
    if count:raise HTTPException(409,f'{count} product{"s are" if count>1 else " is"} sold by the {unit.symbol}. Give {"them" if count>1 else "it"} another unit first.')
    unit.source_attributes={k:v for k,v in unit.source_attributes.items() if k!=OWN}
    audit(db,user,'unit.remove',f'{unit.id}: {unit.symbol}')
    return {'ok':True}
