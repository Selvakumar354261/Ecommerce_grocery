"""Upload a supplier's bill, check what was read, then add its goods to stock."""
import hashlib
import re
from collections import defaultdict
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from starlette.concurrency import run_in_threadpool

from ..catalogue.cost_prices import set_cost
from ..core.db import database
from .invoice_matching import Matcher, item_key, normalise
from .price_history import price_history
from .invoice_reader import MAX_BYTES, UnreadableInvoice, read_invoices
from ..models.master_models import MasterLedger
from ..models import (Branch, Movement, Product, Purchase, PurchaseInvoice, PurchaseInvoiceFile, PurchaseInvoiceLine, Supplier,
    SupplierItemMatch, SupplierProduct, User, Variant, now)
from ..core.pagination import PageQuery
from ..core.security import current_user, scope
from ..core.services import audit, available, get_or_404, idempotent, lock_stock
from ..catalogue.units import unit_policy, validate_quantity

router = APIRouter(prefix='/api/v1/purchase-invoices')
ROLES = ('admin', 'manager')
CENT = Decimal('.01')
MOST = Decimal(100000)

# Words printed for the same unit on bills and in the shop.
WORDS = {'bag': 'bag bags bgs', 'pkt': 'pkt pkts pack packs packet packets pouch pouches', 'nos': 'nos no pcs pc piece pieces each ea unit units',
    'kg': 'kg kgs kilo kilos kilogram kilograms', 'qtl': 'qtl qtls quintal quintals', 'ton': 'ton tons tonne tonnes mt', 'grm': 'g gm gms gram grams grm',
    'liter': 'l lt ltr ltrs liter liters litre litres lit', 'bot': 'bot btl btls bottle bottles', 'tin': 'tin tins', 'can': 'can cans',
    'box': 'box boxes bx', 'bndl': 'bndl bdl bundle bundles', 'dozen': 'dozen dozens doz dz'}
UNIT = {word: name for name, words in WORDS.items() for word in words.split()}
KG = {'kg': Decimal(1), 'qtl': Decimal(100), 'ton': Decimal(1000)}


class LineIn(BaseModel):
    id: int
    variant_id: int | None = None  # None leaves the line out
    quantity: Decimal | None = Field(default=None, gt=0, le=100000, max_digits=14, decimal_places=3)
    unit_cost: Decimal | None = Field(default=None, gt=0, le=1000000, max_digits=12, decimal_places=2)


class ConfirmIn(BaseModel):
    supplier_id: int = Field(gt=0)
    invoice_number: str = Field(default='', max_length=60)
    invoice_date: date | None = None
    lines: list[LineIn] = Field(min_length=1, max_length=500)


def plain(value):
    return f'{value.normalize():f}'


def link_products(db, supplier_id, variant_ids):
    values = [{'supplier_id': supplier_id, 'variant_id': x} for x in sorted(set(variant_ids))]
    if values:
        db.execute(insert(SupplierProduct).values(values).on_conflict_do_nothing())


def last_prices(db, user, supplier_id=None):
    """Newest price paid for each product, by all suppliers or by one. Staff see their own branch only."""
    q = select(Purchase.variant_id, Purchase.unit_cost, Purchase.created_at).where(Purchase.received > 0, Purchase.status != 'cancelled')
    if supplier_id:
        q = q.where(Purchase.supplier_id == supplier_id)
    if user.role != 'admin':
        q = q.where(Purchase.branch_id == user.branch_id)
    return {v: (cost, at) for v, cost, at in db.execute(q.distinct(Purchase.variant_id).order_by(Purchase.variant_id, Purchase.id.desc()))}


def open_branch(db, user, branch_id):
    scope(user, branch_id, ROLES)
    if not get_or_404(db, Branch, branch_id).active:
        raise HTTPException(409, 'This branch is inactive.')


def load(db, user, ident, lock=False):
    invoice = get_or_404(db, PurchaseInvoice, ident, lock)
    scope(user, invoice.branch_id, ROLES)
    return invoice


def lines_of(db, invoice):
    return db.scalars(select(PurchaseInvoiceLine).where(PurchaseInvoiceLine.invoice_id == invoice.id).order_by(PurchaseInvoiceLine.id)).all()


def summary(db, invoice, counts=None):
    supplier = db.get(Supplier, invoice.supplier_id) if invoice.supplier_id else None
    return {'id': invoice.id, 'branch_id': invoice.branch_id, 'supplier_id': invoice.supplier_id, 'supplier': supplier.name if supplier else invoice.supplier_text,
        'supplier_text': invoice.supplier_text, 'supplier_gstin': invoice.supplier_gstin, 'invoice_number': invoice.invoice_number, 'invoice_date': invoice.invoice_date,
        'total': str(invoice.total) if invoice.total is not None else None, 'status': invoice.status, 'warnings': invoice.warnings, 'created_at': invoice.created_at,
        **({'line_count': counts.get(invoice.id, 0)} if counts is not None else {})}


def options(db, user):
    prices = last_prices(db, user)
    return [{'variant_id': v.id, 'product_id': p.id, 'sku': v.sku, 'name': p.name, 'label': v.label, 'unit': v.unit, 'price': str(v.price),
        'last_price': str(prices[v.id][0]) if v.id in prices else None}
        for v, p in db.execute(select(Variant, Product).join(Product, Product.id == Variant.product_id).where(Variant.active == True, Product.active == True).order_by(Product.name, Variant.id))]


def bag_weight(name):
    """'26kg LG Brand' holds 26 kg."""
    found = re.search(r'(\d+(?:\.\d+)?)\s*(?:kgs?|kilo)\b', name.lower())
    return Decimal(found.group(1)) if found else None


def stock_quantity(db, line, unit, name, factor=None):
    """How much of the shop's own unit arrived, or None when a person has to say."""
    total = line.quantity + line.free
    printed, ours = UNIT.get(line.unit.lower()), UNIT.get(unit.lower(), unit.lower())
    if factor:
        value = total * factor
    elif printed == ours or (printed in (None, 'nos') and ours not in KG and not line.unit.strip().lower() in ('case', 'cases', 'carton', 'cartons', 'ctn', 'crate', 'outer')) or (printed is None and not line.unit):
        value = total
    elif ours == 'kg' and printed in KG:
        value = total * KG[printed]
    elif ours == 'kg' and line.weight:
        value = line.weight
    elif printed in KG and bag_weight(name):
        value = total * KG[printed] / bag_weight(name)
    elif printed == 'dozen' and ours in ('nos', 'pkt', 'bot', 'tin', 'can'):
        value = total * 12
    else:
        return None
    step = Decimal(1).scaleb(-unit_policy(db, unit)['decimal_places'])
    exact = value.quantize(step, rounding=ROUND_HALF_UP)
    return exact if abs(value - exact) <= Decimal('.0005') and 0 < exact <= MOST else None


def fill(db, line, variant, name, factor=None):
    """Quantity and price to start with once a product is chosen."""
    quantity = stock_quantity(db, line, variant.unit, name, factor)
    cost = (line.rate * line.quantity / quantity).quantize(CENT, rounding=ROUND_HALF_UP) if quantity else None
    return {'stock_quantity': plain(quantity) if quantity else None, 'unit_cost': str(cost) if cost else None}


@router.post('/upload')
async def upload(request: Request, branch_id: int, filename: str = Query(default='bill', max_length=300), supplier_id: int | None = None,
                 user=Depends(current_user), db=Depends(database)):
    open_branch(db, user, branch_id)
    if supplier_id:
        get_or_404(db, Supplier, supplier_id)
    payload = bytearray()
    async for chunk in request.stream():
        payload.extend(chunk)
        if len(payload) > MAX_BYTES:
            raise HTTPException(422, 'The bill must be 5 MB or smaller.')
    payload = bytes(payload)
    try:
        found = await run_in_threadpool(read_invoices, payload)
    except UnreadableInvoice as error:
        raise HTTPException(422, str(error)) from None
    return await run_in_threadpool(save_upload, db, user, branch_id, filename, payload, found, supplier_id)


def find_supplier(db, data):
    """The GST number is certain; a name must be the same apart from spaces and capitals."""
    if data['gstins']:
        known = dict(db.execute(select(func.upper(MasterLedger.gstin), MasterLedger.supplier_id).where(MasterLedger.supplier_id.is_not(None), func.upper(MasterLedger.gstin).in_(data['gstins']))).all())
        for gstin in data['gstins']:
            if gstin in known:
                return known[gstin]
    wanted = normalise(data['supplier'])
    return next((s.id for s in db.scalars(select(Supplier).order_by(Supplier.id)) if wanted and normalise(s.name) == wanted), None)


def save_upload(db, user, branch_id, filename, payload, found, supplier_id):
    digest = hashlib.sha256(payload).hexdigest()
    # Two uploads of the same file at once must not create two sets of bills.
    db.execute(text('SELECT pg_advisory_xact_lock(:key)'), {'key': int(digest[:15], 16)})
    known = set(db.scalars(select(PurchaseInvoice.file_position).join(PurchaseInvoiceFile, PurchaseInvoice.file_id == PurchaseInvoiceFile.id).where(
        PurchaseInvoiceFile.sha256 == digest, PurchaseInvoice.branch_id == branch_id, PurchaseInvoice.status.in_(('draft', 'confirmed')))))
    fresh = [(position, invoice) for position, invoice in enumerate(found) if position not in known]
    if not fresh:
        raise HTTPException(409, 'This bill was already uploaded. Open it from the list.')
    name = re.sub(r'[\x00-\x1f]', '', filename.replace('\\', '/').split('/')[-1]).strip()[:200] or 'bill'
    stored = db.scalar(select(PurchaseInvoiceFile).where(PurchaseInvoiceFile.sha256 == digest, PurchaseInvoiceFile.name == name).limit(1))
    if not stored:
        stored = PurchaseInvoiceFile(name=name, sha256=digest, content=payload)
        db.add(stored); db.flush()
    created = []
    for position, data in fresh:
        # A supplier chosen on screen counts for a single bill; a file with several is read one by one.
        invoice = PurchaseInvoice(branch_id=branch_id, file_id=stored.id, file_position=position, supplier_id=(supplier_id if len(found) == 1 else None) or find_supplier(db, data),
            supplier_text=data['supplier'], supplier_gstin=(data['gstins'] or [''])[0], invoice_number=data['number'] or '', invoice_date=data['date'], total=data['total'],
            warnings=data['warnings'], created_by=user.id)
        db.add(invoice); db.flush()
        db.add_all(PurchaseInvoiceLine(invoice_id=invoice.id, **line) for line in data['lines'])
        created.append(invoice.id)
    audit(db, user, 'purchase_invoice.upload', stored.id, file=stored.name, invoices=created)
    return {'ids': created, 'already_uploaded': len(found) - len(fresh)}


@router.get('')
def invoices(branch_id: int | None = None, supplier_id: int | None = None, user=Depends(current_user), db=Depends(database), paging: PageQuery = Depends(PageQuery)):
    if user.role != 'admin' or branch_id is not None:
        branch_id = branch_id or user.branch_id
        scope(user, branch_id, ROLES)
    q = select(PurchaseInvoice).where(PurchaseInvoice.status != 'removed')
    if branch_id: q = q.where(PurchaseInvoice.branch_id == branch_id)
    if supplier_id: q = q.where(PurchaseInvoice.supplier_id == supplier_id)
    rows = db.scalars(paging.query(db, q.order_by(PurchaseInvoice.status != 'draft', PurchaseInvoice.id.desc()), 200)).all()
    counts = dict(db.execute(select(PurchaseInvoiceLine.invoice_id, func.count()).where(PurchaseInvoiceLine.invoice_id.in_([x.id for x in rows])).group_by(PurchaseInvoiceLine.invoice_id)).all())
    return paging.result([{**summary(db, x, counts), 'branch_name': db.get(Branch, x.branch_id).name} for x in rows])


@router.get('/products')
def products(user=Depends(current_user), db=Depends(database)):
    scope(user, user.branch_id, ROLES)
    return options(db, user)


@router.get('/{ident}')
def detail(ident: int, supplier_id: int | None = None, user=Depends(current_user), db=Depends(database)):
    invoice = load(db, user, ident)
    lines, result, waiting = lines_of(db, invoice), [], []
    supplier = supplier_id or invoice.supplier_id
    if invoice.status == 'draft':
        saved = {x.item_key: x for x in db.scalars(select(SupplierItemMatch).where(SupplierItemMatch.supplier_id == supplier))} if supplier else {}
        own = set(db.scalars(select(SupplierProduct.variant_id).where(SupplierProduct.supplier_id == supplier))) if supplier else set()
        matcher = Matcher(options(db, user), {key: x.variant_id for key, x in saved.items()}, own)
        waiting = [{'id': o.id, 'name': f'{p.name} · {v.label}', 'quantity': plain(o.quantity - o.received), 'unit': v.unit} for o, v, p in db.execute(
            select(Purchase, Variant, Product).join(Variant, Variant.id == Purchase.variant_id).join(Product, Product.id == Variant.product_id).where(
                Purchase.supplier_id == supplier, Purchase.branch_id == invoice.branch_id, Purchase.status == 'ordered').order_by(Purchase.id))] if supplier else []
    for line in lines:
        entry = {'id': line.id, 'description': line.description, 'pack': line.pack, 'unit': line.unit, 'quantity': plain(line.quantity), 'free': plain(line.free),
            'weight': plain(line.weight) if line.weight else None, 'amount': str(line.amount), 'net': str((line.rate * line.quantity).quantize(CENT)), 'warnings': line.warnings, 'suggestions': []}
        if invoice.status == 'draft':
            ident_, how, suggestions = matcher.match(line.description, line.pack, line.code)
            entry.update(variant_id=ident_, match=how, suggestions=suggestions, stock_quantity=None, unit_cost=None)
            if ident_:
                variant = db.get(Variant, ident_)
                entry.update(fill(db, line, variant, db.get(Product, variant.product_id).name, saved[item_key(line.description, line.pack)].factor if how == 'remembered' else None))
        else:
            bought = db.get(Purchase, line.purchase_id) if line.purchase_id else None
            entry.update(variant_id=bought.variant_id if bought else None, match='saved', product=line.product_name or None,
                stock_quantity=plain(bought.quantity) if bought else None, unit_cost=str(bought.unit_cost) if bought else None)
        result.append(entry)
    people = {x.id: x.name for x in db.scalars(select(User).where(User.id.in_([invoice.created_by, invoice.confirmed_by, invoice.cancelled_by])))}
    history = [{'event': event, 'at': at, 'by': people.get(who, '')} for event, at, who in (('uploaded', invoice.created_at, invoice.created_by), ('confirmed', invoice.confirmed_at, invoice.confirmed_by),
        ('removed' if invoice.status == 'removed' else 'undone', invoice.cancelled_at, invoice.cancelled_by)) if at]
    stored = db.get(PurchaseInvoiceFile, invoice.file_id)
    # A saved bill is compared with what came before it, not with itself.
    first = min((x.purchase_id for x in lines if x.purchase_id), default=None)
    bought = price_history(db, user, {x['variant_id'] for x in result if x['variant_id']}, first)
    return {**summary(db, invoice), 'bought': bought, 'branch_name': db.get(Branch, invoice.branch_id).name, 'file_name': stored.name, 'file_kind': kind_of(stored.content)[0], 'history': history, 'waiting': waiting, 'lines': result}


@router.get('/{ident}/lines/{line_id}/fill')
def fill_line(ident: int, line_id: int, variant_id: int, user=Depends(current_user), db=Depends(database)):
    load(db, user, ident)
    line = get_or_404(db, PurchaseInvoiceLine, line_id)
    if line.invoice_id != ident:
        raise HTTPException(404, 'This item is not on the bill.')
    variant = get_or_404(db, Variant, variant_id)
    return {**fill(db, line, variant, db.get(Product, variant.product_id).name), 'bought': price_history(db, user, [variant_id]).get(variant_id)}


def kind_of(content):
    """Only pictures and PDFs may open inside the page. Anything else is downloaded."""
    if b'%PDF-' in content[:1024]: return 'pdf', 'application/pdf'
    if content[:3] == b'\xff\xd8\xff': return 'image', 'image/jpeg'
    if content[:8] == b'\x89PNG\r\n\x1a\n': return 'image', 'image/png'
    if content[:4] == b'RIFF' and content[8:12] == b'WEBP': return 'image', 'image/webp'
    return 'file', 'application/octet-stream'


@router.get('/{ident}/file')
def original(ident: int, user=Depends(current_user), db=Depends(database)):
    stored = db.get(PurchaseInvoiceFile, load(db, user, ident).file_id)
    kind, media = kind_of(stored.content)
    return Response(stored.content, media_type=media, headers={'Content-Disposition': f"{'attachment' if kind == 'file' else 'inline'}; filename*=UTF-8''{quote(stored.name, safe='')}",
        'X-Content-Type-Options': 'nosniff'})


@router.post('/{ident}/confirm')
def confirm(ident: int, data: ConfirmIn, user=Depends(current_user), db=Depends(database), idempotency_key: str | None = Header(default=None)):
    invoice = load(db, user, ident, lock=True)

    def apply():
        open_branch(db, user, invoice.branch_id)
        if invoice.status != 'draft':
            raise HTTPException(409, 'This bill was already added to stock.' if invoice.status == 'confirmed' else 'This bill was undone or removed. Upload it again.')
        # Locking the supplier also stops the same bill number being saved twice at once.
        supplier, number = get_or_404(db, Supplier, data.supplier_id, True), data.invoice_number.strip()
        if number and db.scalar(select(PurchaseInvoice.id).where(PurchaseInvoice.supplier_id == supplier.id, PurchaseInvoice.status == 'confirmed', func.lower(PurchaseInvoice.invoice_number) == number.lower())):
            raise HTTPException(409, f'Bill {number} from {supplier.name} was already added to stock.')
        lines = {x.id: x for x in lines_of(db, invoice)}
        if len(data.lines) != len(lines) or {x.id for x in data.lines} != set(lines):
            raise HTTPException(409, 'The bill changed. Open it again.')
        chosen = [x for x in data.lines if x.variant_id is not None]
        if not chosen:
            raise HTTPException(422, 'Choose a product for at least one item.')
        stocks = lock_stock(db, invoice.branch_id, {x.variant_id for x in chosen})
        variants = {v.id: v for v in db.scalars(select(Variant).where(Variant.id.in_(stocks)).order_by(Variant.id).with_for_update(key_share=True).execution_options(populate_existing=True))}
        before = {v.id: v.cost_price for v in variants.values()}
        for entry in chosen:
            line, variant = lines[entry.id], variants[entry.variant_id]
            if entry.quantity is None or entry.unit_cost is None:
                raise HTTPException(422, f'{line.description}: enter the quantity and the buying price, or leave the item out.')
            validate_quantity(db, variant.unit, entry.quantity)
            purchase = Purchase(supplier_id=supplier.id, branch_id=invoice.branch_id, variant_id=variant.id, quantity=entry.quantity, received=entry.quantity, unit_cost=entry.unit_cost, status='received')
            db.add(purchase); db.flush()
            stocks[variant.id].on_hand += entry.quantity
            db.add(Movement(branch_id=invoice.branch_id, variant_id=variant.id, delta=entry.quantity, kind='purchase_receive', reference=f'PO-{purchase.id}', reason=f'Bill {number} · {supplier.name}'.replace('  ', ' '), actor_id=user.id))
            line.previous_cost = before[variant.id]
            set_cost(db, user, variant, entry.unit_cost, f'PO-{purchase.id}')
            line.purchase_id, line.product_name = purchase.id, f'{db.get(Product, variant.product_id).name} · {variant.label}'[:300]
            printed = line.quantity + line.free
            factor = (entry.quantity / printed).quantize(Decimal('.00000001')) if printed else 0
            if factor > 0:
                db.merge(SupplierItemMatch(supplier_id=supplier.id, item_key=item_key(line.description, line.pack), variant_id=variant.id, factor=factor))
            db.flush()
        link_products(db, supplier.id, variants)
        invoice.supplier_id, invoice.invoice_number, invoice.invoice_date = supplier.id, number, data.invoice_date
        invoice.status, invoice.confirmed_at, invoice.confirmed_by = 'confirmed', now(), user.id
        audit(db, user, 'purchase_invoice.confirm', invoice.id, supplier=supplier.id, number=number, items=len(chosen), left_out=len(lines) - len(chosen))
        return {'ok': True, 'items': len(chosen), 'left_out': len(lines) - len(chosen)}
    return idempotent(db, user, f'purchase_invoice.confirm.{ident}', idempotency_key, data.model_dump(mode='json'), apply)


@router.post('/{ident}/undo')
def undo(ident: int, user=Depends(current_user), db=Depends(database), idempotency_key: str | None = Header(default=None)):
    invoice = load(db, user, ident, lock=True)

    def apply():
        if invoice.status != 'confirmed':
            raise HTTPException(409, 'Only a bill that was added to stock can be undone.')
        lines = [(x, db.get(Purchase, x.purchase_id)) for x in lines_of(db, invoice) if x.purchase_id]
        totals = defaultdict(Decimal)
        for _, purchase in lines: totals[purchase.variant_id] += purchase.quantity
        stocks = lock_stock(db, invoice.branch_id, set(totals))
        short = list(dict.fromkeys(line.product_name for line, purchase in lines if available(stocks[purchase.variant_id]) < totals[purchase.variant_id]))
        if short:
            raise HTTPException(409, 'Some of these goods were already sold, reserved or moved, so the bill cannot be undone: ' + ', '.join(short[:5]) + '.')
        for line, purchase in reversed(lines):
            stocks[purchase.variant_id].on_hand -= purchase.quantity
            purchase.status = 'cancelled'
            db.add(Movement(branch_id=invoice.branch_id, variant_id=purchase.variant_id, delta=-purchase.quantity, kind='purchase_undo', reference=f'PO-{purchase.id}', reason=f'Bill {invoice.invoice_number} undone', actor_id=user.id))
            variant = get_or_404(db, Variant, purchase.variant_id, True)
            # A cost that was changed since then is left alone.
            if variant.cost_price == purchase.unit_cost: set_cost(db, user, variant, line.previous_cost, f'PO-{purchase.id} undone')
            # A wrong product may be the reason for undoing, so it must not be repeated.
            db.execute(delete(SupplierItemMatch).where(SupplierItemMatch.supplier_id == invoice.supplier_id, SupplierItemMatch.variant_id == purchase.variant_id, SupplierItemMatch.item_key == item_key(line.description, line.pack)))
        invoice.status, invoice.cancelled_at, invoice.cancelled_by = 'cancelled', now(), user.id
        audit(db, user, 'purchase_invoice.undo', invoice.id, number=invoice.invoice_number)
        return {'ok': True}
    return idempotent(db, user, f'purchase_invoice.undo.{ident}', idempotency_key, {}, apply)


@router.delete('/{ident}')
def discard(ident: int, user=Depends(current_user), db=Depends(database)):
    """Takes a bill off the list. The record and its file stay in the database."""
    invoice = load(db, user, ident, lock=True)
    if invoice.status != 'draft':
        raise HTTPException(409, 'Only a bill that is waiting to be checked can be removed.')
    invoice.status, invoice.cancelled_at, invoice.cancelled_by = 'removed', now(), user.id
    audit(db, user, 'purchase_invoice.discard', invoice.id, number=invoice.invoice_number)
    return {'ok': True}
