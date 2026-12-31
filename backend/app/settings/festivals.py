"""Festival decorations for the shop. One saved setting per festival; the shop shows the one whose dates include today."""
import json
from datetime import date, datetime, timedelta, timezone
from typing import Literal, get_args

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select, text

from ..core.db import database
from ..models import SystemSetting, now
from ..core.security import current_user, require
from ..core.services import audit

router=APIRouter(prefix='/api/v1')
KEY='festival:'
MAX_DAYS=60
NAMES={
    'pongal':'Pongal','tamil-new-year':'Tamil New Year','diwali':'Diwali','christmas':'Christmas','new-year':'New Year','ramzan':'Ramzan',
    'onam':'Onam','ayudha-pooja':'Ayudha Pooja','vinayagar':'Vinayagar Chaturthi','national':'Independence / Republic Day','celebration':'Shop celebration',
}

Effect=Literal['garland','pictures','falling','floating','fireworks','opening','tap']

class Festival(BaseModel):
    model_config=ConfigDict(extra='forbid')
    enabled:bool=False
    start:date|None=None
    end:date|None=None
    # The longest possible setting is 496 characters and the column holds 500, so check that before adding fields.
    greeting:str=Field(default='',max_length=120)
    effects:list[Effect]=Field(default_factory=lambda:list(get_args(Effect)),max_length=7)
    piece:Literal['petals','leaves','sparkles','snow','confetti']='petals'
    banner:Literal['big','small']='big'
    street:bool=True
    amount:Literal['few','normal','many']='normal'
    speed:Literal['slow','normal','fast']='normal'
    where:Literal['home','browse','shop']='browse'

    @field_validator('greeting',mode='before')
    @classmethod
    def one_line(cls,value):
        return ' '.join(value.split()) if isinstance(value,str) else value

    @field_validator('greeting')
    @classmethod
    def printable(cls,value):
        if any(ord(c)<32 or ord(c)==127 for c in value):raise ValueError('Use plain text only.')
        return value

    @field_validator('effects')
    @classmethod
    def once_each(cls,value):
        return [name for name in get_args(Effect) if name in value]

    @model_validator(mode='after')
    def rules(self):
        if (self.start is None)!=(self.end is None):raise ValueError('Choose both the first and the last day.')
        if self.start and self.end<self.start:raise ValueError('The last day cannot be before the first day.')
        if self.start and (self.end-self.start).days>=MAX_DAYS:raise ValueError(f'Choose up to {MAX_DAYS} days.')
        if self.enabled and not self.start:raise ValueError('Choose the first and the last day before turning it on.')
        return self

LOOK={'greeting','effects','piece','banner','street','amount','speed','where'}

def load(value):
    """Read a saved setting, including the first version, which had a title, a message and a colour."""
    data=json.loads(value)
    if 'title' in data:
        falling=data.pop('whole_page',False) and data['piece']!='none'
        data['greeting']=' · '.join(x for x in (data.pop('title'),data.pop('message','')) if x)[:120].strip()
        data['effects']=[x for x in get_args(Effect) if x!='falling' or falling]
        if data['piece'] in ('balloons','none'):data['piece']='confetti'
        data.pop('color',None)
    return Festival.model_validate(data)

def india_today():
    return datetime.now(timezone(timedelta(hours=5,minutes=30))).date()

def saved(db):
    rows=db.scalars(select(SystemSetting).where(SystemSetting.key.in_([KEY+ident for ident in NAMES]))).all()
    return {row.key[len(KEY):]:load(row.value) for row in rows}

@router.get('/festival')
def current_festival(db=Depends(database)):
    """Public: the festival the shop shows today, or null."""
    today=india_today()
    for ident,item in saved(db).items():
        if item.enabled and item.start<=today<=item.end:
            return {'id':ident,**item.model_dump(mode='json',include=LOOK)}
    return None

@router.get('/admin/festivals')
def festivals(user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    return {'today':india_today().isoformat(),'festivals':{ident:item.model_dump(mode='json') for ident,item in saved(db).items()}}

@router.put('/admin/festivals/{ident}')
def save_festival(ident:str,data:Festival,user=Depends(current_user),db=Depends(database)):
    require(user,('admin',))
    if ident not in NAMES:raise HTTPException(404,'This festival was not found.')
    # One at a time, so two admins cannot save overlapping dates together.
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext('festivals'))"))
    before=saved(db)
    if data.enabled:
        if data.end<india_today():raise HTTPException(422,'These dates are over. Choose new dates, or turn it off.')
        for other,item in before.items():
            if other!=ident and item.enabled and item.start<=data.end and data.start<=item.end:
                raise HTTPException(409,f'{NAMES[other]} is already on from {item.start:%d-%m-%Y} to {item.end:%d-%m-%Y}. Change the dates of one of them.')
    row=db.get(SystemSetting,KEY+ident)
    if not row:row=SystemSetting(key=KEY+ident,value='{}');db.add(row)
    row.value=data.model_dump_json();row.updated_by=user.id;row.updated_at=now()
    after=data.model_dump(mode='json')
    audit(db,user,'settings.festival.update',ident,before=before[ident].model_dump(mode='json') if ident in before else None,after=after)
    return after
