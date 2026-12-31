"""Additional business fields saved with their existing CHINNU forms."""
from datetime import date, datetime, timedelta, timezone
import hashlib
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import or_, select, text

from ..models import master_models as m
from ..core.db import database
from ..models import Branch, POSCustomer, Product, Supplier, User, Variant
from ..core.security import current_user, require
from ..core.services import audit, get_or_404
from .master_admin import save as save_master
from .units import unit_policy,unit_catalogue


class DetailsInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class ProductDetails(DetailsInput):
    base_unit: str = Field(default='', max_length=80)
    unit_decimal_places: int = Field(default=0, ge=0, le=6)
    alternate_unit: str = Field(default='', max_length=80)
    conversion_factor: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=8)
    conversion_denominator: Decimal | None = Field(default=None, gt=0, max_digits=20, decimal_places=8)
    aliases: list[str] = Field(default_factory=list, max_length=100)
    hsn_code: str = Field(default='', max_length=32)
    taxability: str = Field(default='', max_length=100)
    tax_effective_from: date | None = None
    batch_enabled: bool = False
    perishable: bool = False

    @model_validator(mode='after')
    def conversion(self):
        if self.alternate_unit and self.conversion_factor is None:
            raise ValueError('Enter how many alternate units equal the stock/selling unit.')
        if not self.alternate_unit and (self.conversion_factor is not None or self.conversion_denominator is not None):
            raise ValueError('Enter an alternate unit for the conversion.')
        if any(not alias or len(alias) > 260 for alias in self.aliases):
            raise ValueError('Each alias must contain 1–260 characters.')
        return self


class PartyDetails(DetailsInput):
    address: str = Field(default='', max_length=500)
    email: str = Field(default='', max_length=260)
    gstin: str = Field(default='', max_length=30)
    gst_registration_type: str = Field(default='', max_length=100)
    account_group: str = Field(default='', max_length=260)
    bill_wise: bool = False
    credit_limit: Decimal | None = Field(default=None, ge=0, max_digits=20, decimal_places=4)
    credit_days: int | None = Field(default=None, ge=0, le=36500)


def company(db, user, existing=None):
    if existing: return existing.company_id
    own = db.scalar(select(m.MasterCompany).where(m.MasterCompany.source_key == 'CHINNU-NATIVE'))
    if not own:
        # No setup/profile selection is required in a single-business application.
        own = m.MasterCompany(source_key='CHINNU-NATIVE', name='CHINNU Modern Rice Mill & Cattle Feed')
        db.add(own); db.flush()
        audit(db, user, 'business.profile_created', own.id)
    return own.id


def lock(db):
    db.execute(text('SELECT pg_advisory_xact_lock(250025)'))


def named(db, user, cls, kind, cid, name, **extra):
    field = cls.symbol if cls == m.MasterUnit else cls.name
    matches = db.scalars(select(cls).where(cls.company_id == cid, field == name)).all()
    if len(matches) > 1: raise HTTPException(422, f'Multiple matching {kind} records exist; resolve the duplicate before saving.')
    if matches:
        if cls == m.MasterUnit and 'decimal_places' in extra and matches[0].decimal_places != extra['decimal_places']:
            raise HTTPException(422, f'Unit {name} already uses {matches[0].decimal_places} decimal places.')
        return matches[0].id
    payload = {'company_id': cid, 'symbol' if cls == m.MasterUnit else 'name': name, **extra}
    return save_master(kind, payload, db, user)['id']


def item_for(db, variant_id):
    return db.scalar(select(m.MasterStockItem).where(m.MasterStockItem.variant_id == variant_id))


def product_details(db, variant_id):
    item = item_for(db, variant_id)
    if not item: return None
    variant = db.get(Variant, variant_id)
    return item_details(db,item,variant.unit)


def imported_item_for_product(db, product_id):
    rows=db.scalars(select(m.MasterStockItem).where(m.MasterStockItem.variant_id.is_(None),m.MasterStockItem.source_attributes['product_id'].as_integer()==product_id)).all()
    if len(rows)>1:raise HTTPException(409,'Multiple imported stock items refer to this product. Resolve the mapping before editing.')
    return rows[0] if rows else None


def item_details(db,item,unit):
    alternate = db.get(m.MasterUnit, item.alternate_unit_id) if item.alternate_unit_id else None
    tax = db.scalar(select(m.MasterTaxDetail).where(m.MasterTaxDetail.stock_item_id == item.id).order_by(m.MasterTaxDetail.effective_from.desc(), m.MasterTaxDetail.id.desc()))
    return {'base_unit': unit, 'unit_decimal_places': unit_policy(db,unit)['decimal_places'],
        'alternate_unit': alternate.symbol if alternate else '',
        'conversion_factor': str(item.conversion_numerator) if item.conversion_numerator else None,
        'conversion_denominator': str(item.conversion_denominator) if item.conversion_denominator else None,
        'aliases': item.aliases, 'hsn_code': tax.hsn_code or '' if tax else '',
        'taxability': tax.taxability or '' if tax else '', 'tax_effective_from': tax.effective_from if tax else None,
        'batch_enabled': item.batch_enabled, 'perishable': item.perishable}


def save_product_details(db, user, product, variant, details):
    if details is None:
        stored = product_details(db, variant.id)
        if stored is None: return
        details = ProductDetails.model_validate(stored)
    lock(db)
    old = item_for(db, variant.id)
    # The existing selling unit is the sole operational stock unit. Older clients
    # may echo these derived fields, but cannot supply a second unit definition.
    if details.base_unit and details.base_unit != variant.unit:
        raise HTTPException(422, 'Stock and selling must use the same unit. Select the stock / selling unit in the product form.')
    if details.alternate_unit == variant.unit:
        raise HTTPException(422, 'The alternate unit must differ from the stock / selling unit.')
    if not old and not any((details.alternate_unit, details.aliases, details.hsn_code, details.taxability, details.batch_enabled, details.perishable)):
        return
    cid = company(db, user, old)
    previous_base = db.get(m.MasterUnit, old.base_unit_id) if old and old.base_unit_id else None
    precision = unit_policy(db,variant.unit)['decimal_places']
    if previous_base and previous_base.symbol != variant.unit and db.scalar(select(m.MasterOpeningStock.id).where(m.MasterOpeningStock.stock_item_id == old.id).limit(1)):
        raise HTTPException(409, 'Historical stock uses a different unit. Reconcile its opening balances before changing the linked stock unit.')
    base = named(db, user, m.MasterUnit, 'units', cid, variant.unit, decimal_places=precision)
    # An existing alternate unit retains its own precision; a newly named one defaults to 3.
    alternate = None
    if details.alternate_unit:
        alternate = db.scalar(select(m.MasterUnit.id).where(m.MasterUnit.company_id == cid, m.MasterUnit.symbol == details.alternate_unit))
        if alternate is None: alternate = named(db, user, m.MasterUnit, 'units', cid, details.alternate_unit, decimal_places=3)
    # Preserve an imported hierarchy. For a new item, connect the existing category.
    group = old.group_id if old and old.group_id else named(db, user, m.MasterStockGroup, 'stock-groups', cid, product.category)
    saved = save_master('stock-items', {'company_id': cid, 'name': product.name+' / '+variant.label,
        'group_id': group, 'variant_id': variant.id, 'base_unit_id': base, 'alternate_unit_id': alternate,
        'conversion_numerator': str(details.conversion_factor) if details.conversion_factor is not None else None,
        'conversion_denominator': str(details.conversion_denominator or 1) if alternate else None, 'aliases': details.aliases,
        'batch_enabled': details.batch_enabled, 'perishable': details.perishable}, db, user, old.id if old else None)
    taxes = db.scalars(select(m.MasterTaxDetail).where(m.MasterTaxDetail.stock_item_id == saved['id']).order_by(m.MasterTaxDetail.effective_from.desc(), m.MasterTaxDetail.id.desc())).all()
    if details.hsn_code or details.taxability or taxes:
        effective = details.tax_effective_from or (taxes[0].effective_from if taxes else datetime.now(timezone(timedelta(hours=5, minutes=30))).date())
        tax = next((r for r in taxes if r.effective_from == effective), None)
        save_master('tax-details', {'stock_item_id': saved['id'], 'effective_from': effective,
            'hsn_code': details.hsn_code or None, 'taxability': details.taxability or None}, db, user, tax.id if tax else None)


def single(rows, label):
    if len(rows) > 1: raise HTTPException(409, f'Multiple linked {label} exist. Contact support to reconcile them before editing.')
    return rows[0] if rows else None


def party_for(db, supplier=None, customer=None, account=None):
    conditions = []
    if supplier: conditions.append(m.MasterLedger.supplier_id == supplier.id)
    if customer: conditions.append(m.MasterLedger.customer_id == customer.id)
    if account: conditions.append(m.MasterLedger.account_id == account.id)
    return single(db.scalars(select(m.MasterLedger).where(or_(*conditions))).all(), 'party records') if conditions else None


def party_details(db, ledger):
    if not ledger: return None
    group = db.get(m.MasterLedgerGroup, ledger.group_id) if ledger.group_id else None
    return {'address': ledger.address or '', 'email': ledger.email or '', 'gstin': ledger.gstin or '',
        'gst_registration_type': ledger.gst_registration_type or '', 'account_group': group.name if group else '',
        'bill_wise': ledger.bill_wise, 'credit_limit': str(ledger.credit_limit) if ledger.credit_limit is not None else None,
        'credit_days': ledger.credit_days}


def save_party_details(db, user, details, supplier=None, customer=None, account=None):
    if details is None: return
    lock(db)
    old = party_for(db, supplier, customer, account)
    cid = company(db, user, old)
    native = supplier or account or customer
    group_name = details.account_group or ('Sundry Creditors' if supplier else 'Sundry Debtors')
    group = named(db, user, m.MasterLedgerGroup, 'ledger-groups', cid, group_name)
    values = details.model_dump(exclude={'account_group'})
    values.update(company_id=cid, name=native.name, group_id=group,
        mobile=customer.mobile if customer else account.phone if account else None,
        phone=supplier.phone if supplier else None)
    # Preserve a shared supplier/customer ledger's other existing native link.
    if supplier: values['supplier_id'] = supplier.id
    if customer: values['customer_id'] = customer.id
    if account: values['account_id'] = account.id
    return save_master('ledgers', values, db, user, old.id if old else None)


def location_for(db, branch_id):
    return single(db.scalars(select(m.MasterLocation).where(m.MasterLocation.branch_id == branch_id)).all(), 'stock locations')


def save_location(db, user, branch, name):
    if name is None: return
    lock(db)
    old = location_for(db, branch.id)
    if not name.strip():
        if old: raise HTTPException(422, 'An existing stock-location name cannot be cleared.')
        return
    cid = company(db, user, old)
    save_master('locations', {'company_id': cid, 'name': name.strip(), 'branch_id': branch.id}, db, user, old.id if old else None)


router = APIRouter(prefix='/api/v1/admin', tags=['Integrated business details'])


def admin(user=Depends(current_user)):
    require(user, ('admin',)); return user


@router.get('/products/{ident}/details')
def product_fields(ident: int, user=Depends(admin), db=Depends(database)):
    get_or_404(db, Product, ident)
    return {str(v.id): product_details(db, v.id) for v in db.scalars(select(Variant).where(Variant.product_id == ident))}


@router.get('/products/{ident}/selling-draft')
def product_selling_draft(ident:int,user=Depends(admin),db=Depends(database)):
    product=get_or_404(db,Product,ident)
    if db.scalar(select(Variant.id).where(Variant.product_id==ident).limit(1)):
        raise HTTPException(409,'This product already has selling options. Refresh the product list.')
    item=imported_item_for_product(db,ident)
    base=db.get(m.MasterUnit,item.base_unit_id) if item and item.base_unit_id else None
    choices=unit_catalogue(db)
    definition=next((u for u in choices if base and u['symbol']==base.symbol),None)
    unit=definition['symbol'] if definition else ''
    details=item_details(db,item,base.symbol) if item and base else None
    sku='TALLY-'+hashlib.sha256(item.source_guid.encode()).hexdigest()[:24].upper() if item else 'PRD-'+str(ident)
    return {'sku':sku,'label':base.symbol if base else '', 'unit':unit,'price':'','wholesale_price':'','cost_price':None,
        'min_qty':definition['default_min_qty'] if definition else '1',
        'step':definition['default_step'] if definition else '1',
        'max_qty':definition['default_max_qty'] if definition else '100','details':details}


@router.get('/branches/{ident}/details')
def branch_fields(ident: int, user=Depends(admin), db=Depends(database)):
    get_or_404(db, Branch, ident)
    location = location_for(db, ident)
    return {'stock_location_name': location.name if location else ''}


@router.get('/customers/{mobile}/business-details')
def customer_fields(mobile: str, user=Depends(admin), db=Depends(database)):
    customer = db.scalar(select(POSCustomer).where(POSCustomer.mobile == mobile))
    account = db.scalar(select(User).where(User.role == 'customer', User.phone == mobile))
    if not customer and not account: raise HTTPException(404, 'Customer not found.')
    return party_details(db, party_for(db, customer=customer, account=account))


@router.put('/customers/{mobile}/business-details')
def save_customer_fields(mobile: str, data: PartyDetails, user=Depends(admin), db=Depends(database)):
    lock(db)
    customer = db.scalar(select(POSCustomer).where(POSCustomer.mobile == mobile))
    account = db.scalar(select(User).where(User.role == 'customer', User.phone == mobile))
    if not customer and not account: raise HTTPException(404, 'Customer not found.')
    save_party_details(db, user, data, customer=customer, account=account)
    return party_details(db, party_for(db, customer=customer, account=account))
