"""What the shop paid for a product before, to compare with the price on a new bill."""
from collections import defaultdict

from sqlalchemy import func, literal_column, or_, select

from ..core.services import money
from ..models import Branch, Purchase, PurchaseInvoice, PurchaseInvoiceLine, Supplier

SHOWN = 12


def price_history(db, user, variant_ids, before=None):
    """variant id -> its earlier purchases, newest first by the date on the bill. Goods must have arrived; undone bills do not count.

    Only administrators see other branches. `before` leaves out that purchase and every later one."""
    variant_ids = set(variant_ids)
    if not variant_ids:
        return {}
    bought_on = func.coalesce(PurchaseInvoice.invoice_date, func.date(func.timezone(literal_column("'Asia/Kolkata'"), Purchase.created_at)))
    each, newest = Purchase.variant_id, (bought_on.desc(), Purchase.id.desc())
    q = select(Purchase.id, each.label('variant_id'), Purchase.supplier_id, Purchase.branch_id, Purchase.received, Purchase.unit_cost, bought_on.label('day'), PurchaseInvoice.invoice_number.label('bill'),
        func.row_number().over(partition_by=each, order_by=newest).label('place'), func.row_number().over(partition_by=each, order_by=(Purchase.unit_cost, *newest)).label('cheap'),
        func.count().over(partition_by=each).label('times'), (func.sum(Purchase.unit_cost * Purchase.received).over(partition_by=each) / func.sum(Purchase.received).over(partition_by=each)).label('average')
        ).outerjoin(PurchaseInvoiceLine, PurchaseInvoiceLine.purchase_id == Purchase.id).outerjoin(PurchaseInvoice, PurchaseInvoice.id == PurchaseInvoiceLine.invoice_id).where(
        each.in_(variant_ids), Purchase.received > 0, Purchase.status != 'cancelled')
    if user.role != 'admin':
        q = q.where(Purchase.branch_id == user.branch_id)
    if before:
        q = q.where(Purchase.id < before)
    x = q.subquery()
    found = defaultdict(lambda: {'recent': []})
    for row in db.execute(select(x, Supplier.name.label('supplier'), Branch.name.label('branch')).join(Supplier, Supplier.id == x.c.supplier_id).join(Branch, Branch.id == x.c.branch_id).where(
            or_(x.c.place <= SHOWN, x.c.cheap == 1)).order_by(x.c.variant_id, x.c.place)):
        entry = {'id': row.id, 'date': row.day, 'supplier_id': row.supplier_id, 'supplier': row.supplier, 'branch': row.branch, 'bill': row.bill or '', 'quantity': f'{row.received.normalize():f}', 'unit_cost': str(row.unit_cost)}
        mine = found[row.variant_id]
        mine.update(times=row.times, average=str(money(row.average)))
        if row.place <= SHOWN: mine['recent'].append(entry)
        if row.cheap == 1: mine['lowest'] = entry
    return dict(found)
