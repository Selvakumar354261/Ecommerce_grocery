"""Admin-only, validated editing of business master metadata and explicit links.

This module deliberately never posts opening balances into live stock or turns a
ledger into a customer login. Table names and editable fields are server-owned.
"""
from datetime import date
from decimal import Decimal
import json
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import ConfigDict, Field, ValidationError, create_model
from sqlalchemy import Boolean, Date, Integer, JSON, Numeric, String, Text, func, or_, select, text

from ..models import master_models as m
from ..core.db import database
from ..models import Branch, POSCustomer, Product, Supplier, User, Variant
from ..core.security import current_user, require
from ..core.services import audit, get_or_404

router = APIRouter(prefix='/api/v1/admin/masters', tags=['Business masters'])
REGISTRY = {
    'companies': (m.MasterCompany, 'Business profiles'),
    'units': (m.MasterUnit, 'Units of measure'),
    'stock-groups': (m.MasterStockGroup, 'Product groups'),
    'ledger-groups': (m.MasterLedgerGroup, 'Account groups'),
    'ledgers': (m.MasterLedger, 'Party & account details'),
    'locations': (m.MasterLocation, 'Stock locations'),
    'stock-items': (m.MasterStockItem, 'Product master details'),
    'tax-details': (m.MasterTaxDetail, 'Tax classifications'),
    'opening-stock': (m.MasterOpeningStock, 'Historical opening stock'),
    'opening-balances': (m.MasterOpeningBalance, 'Historical opening balances'),
    'voucher-types': (m.MasterVoucherType, 'Voucher definitions'),
}
TABLES = {model.__tablename__: key for key, (model, _) in REGISTRY.items()}
REFERENCES = {**{model.__tablename__: model for model, _ in REGISTRY.values()},
              'variants': Variant, 'branches': Branch, 'pos_customers': POSCustomer, 'suppliers': Supplier, 'users': User}
HIDDEN = {'id', 'source_guid', 'source_key', 'source_alter_id'}
LABELS = {
    'company_id': 'Business profile', 'group_id': 'Group', 'variant_id': 'CHINNU product / selling option',
    'customer_id': 'CHINNU store customer (optional)', 'supplier_id': 'CHINNU supplier (optional)',
    'branch_id': 'CHINNU branch (optional)', 'base_unit_id': 'Base unit', 'alternate_unit_id': 'Alternate unit',
    'stock_item_id': 'Product master', 'stock_group_id': 'Product group', 'ledger_id': 'Party / account',
    'location_id': 'Stock location', 'as_of': 'Balance date', 'source_attributes': 'Additional metadata (JSON)',
    'conversion_numerator': 'Alternate units per base unit: numerator',
    'conversion_denominator': 'Alternate units per base unit: denominator',
}
LIMITS = {'decimal_places': (0, 6), 'credit_days': (0, 36500), 'credit_limit': (0, None),
          'conversion_numerator': (None, None), 'conversion_denominator': (None, None)}


def admin(user=Depends(current_user)):
    require(user, ('admin',))
    return user


def model_for(kind):
    if kind not in REGISTRY:
        raise HTTPException(404, 'Unknown business master.')
    return REGISTRY[kind][0]


def reference(column):
    return next((fk.target_fullname.split('.')[0] for fk in column.foreign_keys), None)


def field_info(column):
    ref = reference(column)
    kind = ('reference' if ref else 'boolean' if isinstance(column.type, Boolean) else
            'date' if isinstance(column.type, Date) else 'decimal' if isinstance(column.type, Numeric) else
            'integer' if isinstance(column.type, Integer) else 'json' if isinstance(column.type, JSON) else 'text')
    info = {'name': column.name, 'label': LABELS.get(column.name, column.name.replace('_', ' ').capitalize()),
            'type': kind, 'required': not column.nullable and column.default is None and column.server_default is None,
            'reference': TABLES.get(ref, ref), 'nullable': column.nullable,
            'multiline': isinstance(column.type, Text) or kind == 'json'}
    if isinstance(column.type, String): info['max_length'] = column.type.length
    if column.name in LIMITS: info['min'], info['max'] = LIMITS[column.name]
    if isinstance(column.type, Numeric): info['precision'], info['scale'] = column.type.precision, column.type.scale
    return info


def validate_payload(model, payload, existing=None):
    fields = {}
    for c in model.__table__.columns:
        if c.name in HIDDEN: continue
        args = {}
        if isinstance(c.type, Boolean): typ = bool
        elif isinstance(c.type, Date): typ = date
        elif isinstance(c.type, Integer):
            typ = int
            if reference(c): args['gt'] = 0
            if c.name in LIMITS:
                lo, hi = LIMITS[c.name]
                if lo is not None: args['ge'] = lo
                if hi is not None: args['le'] = hi
        elif isinstance(c.type, Numeric):
            typ = Decimal
            args.update(max_digits=c.type.precision, decimal_places=c.type.scale, allow_inf_nan=False)
            if c.name in ('credit_limit',): args['ge'] = 0
            if c.name.startswith('conversion_'): args['gt'] = 0
        elif isinstance(c.type, JSON): typ = list[str] if c.name == 'aliases' else dict
        else:
            typ = str
            args['max_length'] = c.type.length if isinstance(c.type, String) and c.type.length else 10000
            if not c.nullable: args['min_length'] = 1
        if c.nullable: typ = typ | None
        if existing is not None: default = getattr(existing, c.name)
        elif c.nullable: default = None
        elif isinstance(c.type, JSON): default = [] if c.name == 'aliases' else {}
        elif isinstance(c.type, Boolean): default = False
        elif c.name == 'decimal_places': default = 0
        else: default = ...
        fields[c.name] = (typ, Field(default=default, **args))
    schema = create_model('BusinessMasterInput', __config__=ConfigDict(extra='forbid', str_strip_whitespace=True), **fields)
    try:
        values = schema.model_validate(payload).model_dump()
        for c in model.__table__.columns:
            if isinstance(c.type, JSON) and values.get(c.name) is not None:
                try: encoded = json.dumps(values[c.name], allow_nan=False)
                except (TypeError, ValueError): raise HTTPException(422, 'Metadata must contain valid finite JSON values.')
                if len(encoded.encode('utf-8')) > 65536: raise HTTPException(422, 'Each metadata field must be at most 64 KB.')
        aliases = values.get('aliases', [])
        if aliases is not None and (len(aliases) > 100 or any(not value.strip() or len(value) > 260 for value in aliases)):
            raise HTTPException(422, 'Use at most 100 nonempty aliases, each up to 260 characters.')
        return values
    except ValidationError as exc:
        raise HTTPException(422, ' '.join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()))


def view(obj):
    return {c.name: str(getattr(obj, c.name)) if isinstance(getattr(obj, c.name), Decimal) else getattr(obj, c.name)
            for c in obj.__table__.columns}


def company_of(db, obj):
    if isinstance(obj, m.MasterCompany): return obj.id
    if hasattr(obj, 'company_id'): return obj.company_id
    if isinstance(obj, m.MasterTaxDetail):
        target = db.get(m.MasterStockItem, obj.stock_item_id) if obj.stock_item_id else db.get(m.MasterStockGroup, obj.stock_group_id)
        return target.company_id if target else None
    if isinstance(obj, m.MasterOpeningStock): return db.get(m.MasterStockItem, obj.stock_item_id).company_id
    if isinstance(obj, m.MasterOpeningBalance): return db.get(m.MasterLedger, obj.ledger_id).company_id


def validate_links(db, model, values, existing):
    if model == m.MasterUnit and existing and (values.get('decimal_places') != existing.decimal_places or values.get('symbol') != existing.symbol):
        owner=db.get(m.MasterCompany,existing.company_id)
        if owner.source_key == 'CHINNU-NATIVE' and db.scalar(select(Variant.id).where(Variant.unit == existing.symbol).limit(1)):
            raise HTTPException(422, 'A unit name or precision cannot change after a product uses it. Existing stock and receipts must retain their quantity rules.')
    company = values.get('company_id')
    if existing and 'company_id' in values and company != existing.company_id:
        raise HTTPException(422, 'An existing master cannot be moved to another business profile.')
    owners = []
    for c in model.__table__.columns:
        target = reference(c)
        ident = values.get(c.name)
        if not target or ident is None: continue
        obj = get_or_404(db, REFERENCES[target], ident)
        if c.name == 'account_id' and obj.role != 'customer':
            raise HTTPException(422, 'Only a customer account can be linked to party details.')
        if target.startswith('master_'):
            owner = company_of(db, obj)
            if owner is not None: owners.append(owner)
        if c.name == 'parent_id' and existing:
            seen = {existing.id}
            while obj:
                if obj.id in seen: raise HTTPException(422, 'A group/location cannot contain a hierarchy cycle.')
                seen.add(obj.id); obj = db.get(model, obj.parent_id) if obj.parent_id else None
    if company is not None: owners.append(company)
    if len(set(owners)) > 1: raise HTTPException(422, 'All referenced masters must belong to the same business profile.')
    if model == m.MasterCompany and values.get('financial_year_start') and values.get('financial_year_end') and values['financial_year_end'] < values['financial_year_start']:
        raise HTTPException(422, 'Financial year end must not precede its start.')
    if model == m.MasterStockItem:
        base, alternate = values.get('base_unit_id'), values.get('alternate_unit_id')
        numerator, denominator = values.get('conversion_numerator'), values.get('conversion_denominator')
        if alternate is None and (numerator is not None or denominator is not None):
            raise HTTPException(422, 'Choose an alternate unit for a conversion.')
        if alternate is not None and (base is None or base == alternate or numerator is None or denominator is None):
            raise HTTPException(422, 'A conversion needs distinct base/alternate units and both positive factors.')
        variant = values.get('variant_id')
        if variant is not None and db.scalar(select(m.MasterStockItem.id).where(m.MasterStockItem.variant_id == variant, m.MasterStockItem.id != (existing.id if existing else -1))):
            raise HTTPException(422, 'This selling option already has master details.')
    if model == m.MasterTaxDetail and bool(values.get('stock_item_id')) == bool(values.get('stock_group_id')):
        raise HTTPException(422, 'Select either a product master or a product group, not both.')
    if model == m.MasterLedger:
        if values.get('customer_id') and values.get('account_id'):
            customer = db.get(POSCustomer, values['customer_id'])
            account = db.get(User, values['account_id'])
            if customer.mobile != account.phone:
                raise HTTPException(422, 'The linked store and online customer must have the same mobile number.')
        for field in ('customer_id', 'supplier_id', 'account_id'):
            if values.get(field) and db.scalar(select(m.MasterLedger.id).where(m.MasterLedger.company_id == company, getattr(m.MasterLedger, field) == values[field], m.MasterLedger.id != (existing.id if existing else -1))):
                raise HTTPException(422, 'That CHINNU party is already linked in this business profile.')
    if model == m.MasterLocation and values.get('branch_id') and existing:
        linked = db.scalars(select(m.MasterOpeningStock).where(m.MasterOpeningStock.location_id == existing.id)).first()
        if linked and existing.branch_id != values['branch_id']:
            raise HTTPException(422, 'A location with historical balances cannot be reassigned to another branch.')


@router.get('/schema')
def schema(user=Depends(admin)):
    return [{'key': key, 'label': label, 'fields': [field_info(c) for c in model.__table__.columns if c.name not in HIDDEN]}
            for key, (model, label) in REGISTRY.items()]


@router.get('/options')
def options(company_id: int | None = Query(None, gt=0), db=Depends(database), user=Depends(admin)):
    result = {}
    for table, model in REFERENCES.items():
        # Opening balances and tax details are never selectable foreign targets.
        if model in (m.MasterOpeningStock, m.MasterOpeningBalance, m.MasterTaxDetail): continue
        q = select(model)
        if model == User: q = q.where(User.role == 'customer')
        if company_id and hasattr(model, 'company_id'): q = q.where(model.company_id == company_id)
        if model == Variant:
            rows = db.execute(select(Variant, Product.name).join(Product).order_by(Product.name, Variant.label).limit(5001)).all()
            entries = [{'id': v.id, 'label': f'{name} / {v.label} ({v.sku})'} for v, name in rows]
        else:
            label = 'symbol' if model == m.MasterUnit else 'name'
            rows = db.scalars(q.order_by(getattr(model, label), model.id).limit(5001)).all()
            entries = [{'id': r.id, 'label': getattr(r, label) + (f' ({r.mobile})' if model == POSCustomer else '')} for r in rows]
        result[TABLES.get(table, table)] = {'items': entries[:5000], 'truncated': len(entries) > 5000}
    return result


@router.get('/{kind}')
def listing(kind: str, company_id: int | None = Query(None, gt=0), variant_id: int | None = Query(None, gt=0), branch_id: int | None = Query(None, gt=0), q: str = Query('', max_length=100), page: int = Query(1, ge=1), db=Depends(database), user=Depends(admin)):
    model = model_for(kind)
    query = select(model)
    if variant_id is not None:
        if model != m.MasterStockItem: raise HTTPException(422, 'Selling-option filter is only available for product masters.')
        query = query.where(model.variant_id == variant_id)
    if branch_id is not None:
        if model != m.MasterLocation: raise HTTPException(422, 'Branch filter is only available for stock locations.')
        query = query.where(model.branch_id == branch_id)
    if company_id:
        if hasattr(model, 'company_id'): query = query.where(model.company_id == company_id)
        elif model == m.MasterCompany: query = query.where(model.id == company_id)
        elif model == m.MasterOpeningBalance: query = query.join(m.MasterLedger).where(m.MasterLedger.company_id == company_id)
        elif model == m.MasterOpeningStock: query = query.join(m.MasterStockItem).where(m.MasterStockItem.company_id == company_id)
        elif model == m.MasterTaxDetail:
            query = query.where(or_(model.stock_item_id.in_(select(m.MasterStockItem.id).where(m.MasterStockItem.company_id == company_id)), model.stock_group_id.in_(select(m.MasterStockGroup.id).where(m.MasterStockGroup.company_id == company_id))))
    if q.strip():
        fields = [getattr(model, name) for name in ('name', 'symbol', 'hsn_code') if hasattr(model, name)]
        if fields: query = query.where(or_(*(f.icontains(q.strip(), autoescape=True) for f in fields)))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    return {'items': [view(r) for r in db.scalars(query.order_by(model.id.desc()).offset((page-1)*25).limit(25))], 'total': total, 'page': page}


def save(kind, payload, db, user, ident=None):
    model = model_for(kind)
    # Serialise master edits, including hierarchy/link checks, across admin sessions.
    db.execute(text('SELECT pg_advisory_xact_lock(250025)'))
    existing = get_or_404(db, model, ident, True) if ident else None
    values = validate_payload(model, payload, existing)
    validate_links(db, model, values, existing)
    if existing:
        for key, value in values.items(): setattr(existing, key, value)
        obj = existing
    else:
        if hasattr(model, 'source_guid'): values['source_guid'] = 'CHINNU-'+str(uuid4())
        if model == m.MasterCompany: values['source_key'] = 'CHINNU-'+str(uuid4())
        obj = model(**values); db.add(obj)
    db.flush()
    audit(db, user, 'master.update' if existing else 'master.create', f'{kind}:{obj.id}')
    return view(obj)


@router.post('/{kind}', status_code=201)
def create(kind: str, payload: dict, db=Depends(database), user=Depends(admin)):
    return save(kind, payload, db, user)


@router.put('/{kind}/{ident}')
def update(kind: str, ident: int, payload: dict, db=Depends(database), user=Depends(admin)):
    return save(kind, payload, db, user, ident)
