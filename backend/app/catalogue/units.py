"""Server-owned selling/stock unit catalogue and quantity rules."""
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select

from ..models.master_models import MasterCompany, MasterUnit


BUILTINS = {
    'pack': ('Pack', 0, '1'), 'piece': ('Piece', 0, '1'),
    'kg': ('Kilogram', 3, '0.25'), 'litre': ('Litre', 3, '0.25'),
}
MEASURED = {'grm', 'liter', 'milliliter', 'hr', 'dy', 'Min', 'Point'}
TALLY_UNITS = {'bag','bndl','bot','Box','can','dy','grm','hr','kg','liter','milliliter','Min','nos','pkt','Point','Tin'}
PRODUCT_UNITS = TALLY_UNITS - {'dy','hr','Min','Point'}
OWN = 'selling_unit'  # Marks, in source_attributes, a unit the shop added for selling.


def is_own(unit):
    return unit.symbol not in TALLY_UNITS and bool((unit.source_attributes or {}).get(OWN))


def native_units(db):
    return db.scalars(select(MasterUnit).join(MasterCompany).where(MasterCompany.source_key == 'CHINNU-NATIVE').order_by(MasterUnit.symbol)).all()


def unit_catalogue(db, include_legacy=False):
    result = {symbol: {'symbol': symbol, 'name': name, 'decimal_places': precision,
        'default_min_qty': minimum, 'default_step': minimum, 'default_max_qty': '100'}
        for symbol, (name, precision, minimum) in BUILTINS.items()} if include_legacy else {}
    for unit in native_units(db):
        own = is_own(unit)
        # Other units may exist only as the second unit of a product, so they are not offered.
        if unit.symbol not in TALLY_UNITS and not own: continue
        if not include_legacy and unit.symbol not in PRODUCT_UNITS and not own: continue
        if unit.symbol in BUILTINS:
            name,precision,minimum=BUILTINS[unit.symbol]
            result[unit.symbol]={'symbol':unit.symbol,'name':unit.formal_name or name,'decimal_places':precision,
                'default_min_qty':minimum,'default_step':minimum,'default_max_qty':'100'}
            continue  # Never alter existing operational kg quantity rules.
        # Operational quantities are Numeric(...,3); unsupported future units are
        # rejected rather than silently rounded to fit the stock ledger.
        if len(unit.symbol) > 20 or unit.decimal_places > 3: continue
        minimum = str(Decimal(1).scaleb(-unit.decimal_places)) if unit.symbol in MEASURED else '1'
        if own and unit.decimal_places: minimum = '0.1' if unit.decimal_places == 1 else '0.25'
        result[unit.symbol] = {'symbol': unit.symbol, 'name': unit.formal_name or unit.symbol,
            'decimal_places': unit.decimal_places, 'default_min_qty': minimum,
            'default_step': minimum, 'default_max_qty': '100'}
    return list(result.values())


def unit_policy(db, symbol):
    # Hidden legacy units remain valid for old products/receipts and API clients.
    policy = next((u for u in unit_catalogue(db,include_legacy=True) if u['symbol'] == symbol), None)
    if policy is None: raise HTTPException(422, f'The unit "{symbol}" is not set up in this shop. Choose one from the unit list, or add it in Settings > Units.')
    return policy


def validate_quantity(db, symbol, quantity):
    precision = unit_policy(db, symbol)['decimal_places']
    if not quantity.is_finite() or quantity % Decimal(1).scaleb(-precision) != 0:
        raise HTTPException(422, f'{symbol} quantities allow at most {precision} decimal places.')


def validate_variant(db, variant):
    unit_policy(db, variant.unit)
    for qty in (variant.min_qty, variant.step, variant.max_qty): validate_quantity(db, variant.unit, qty)
    for field in ('retail_price_slabs','wholesale_price_slabs'):
        for slab in getattr(variant,field,[]):validate_quantity(db,variant.unit,slab.from_qty)


def mix_group(unit, step):
    """Loose goods are counted in their own unit; packs, bags and bottles are all "pieces"."""
    loose = unit in {'kg','litre','grm','liter','milliliter'} or unit not in TALLY_UNITS | set(BUILTINS) and step % 1 != 0
    return unit if loose else 'pieces'


def needs_quantity_entry(variant):
    return variant.unit in {'kg', 'litre'} | MEASURED or any(q != q.to_integral_value() for q in (variant.min_qty, variant.step))
