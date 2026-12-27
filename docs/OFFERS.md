# Offers and voucher codes

Open **Admin > Offers & vouchers > Create offer**. The administrator chooses:

1. Offer name, automatic application or voucher code, fixed/percentage discount.
2. All or selected products and branches, minimum eligible-product spend, optional
   maximum saving.
3. Optional start/end dates, total uses, uses per customer, and enabled/paused state.

The page is administrator-only. Managers, cashiers and customers cannot create
or change offers through the backend endpoints either. Empty product/branch
selections mean all; selected products include all their selling options. Dates
are entered in the browser's local timezone and stored with timezone information.

## Checkout rules

- This release covers online orders, not POS/return-exchange settlements.
- With no code, the backend selects the largest eligible automatic discount.
- An entered voucher replaces automatic-offer selection; offers never stack.
- Percentage offers allow greater than zero through 99 percent. Fixed discounts
  and percentage caps are limited to eligible product value, exclude delivery,
  and leave at least INR 0.01 payable for merchandise. Free-order fulfilment is
  not introduced.
- The minimum applies to the subtotal of eligible products, not unrelated items
  added to the basket. Delivery charges never count toward that minimum.
- The backend checks active state, dates, product/branch scope and quotas again
  inside order placement. Discount and totals from clients are not trusted.
- A provided expected discount detects stale quotes with HTTP 409, requiring a
  branch/offer refresh. Invalid vouchers return a customer-facing explanation.
- Usage is consumed on order placement, including later cancellations, rejections
  and expired reservations. It is not automatically restored. Retried successful
  requests use existing order idempotency and do not consume another use.
- Offer-row locks serialize quota checks and redemption. A separate redemption
  table records order/customer/amount. Offer edits do not change saved order name,
  voucher code, discount or total. Manual outside-coverage delivery approval adds
  its charge to the already discounted merchandise total.

The customer website and Flutter customer source include optional voucher entry
and show savings. Rebuild the customer app to install its updated UI. Older app
clients can receive automatic backend discounts; their existing payload contract
is retained. Delivery/payment collection uses the final saved order total.

## Storage and deployment

Revision 0027 creates `offers` and `offer_redemptions`, and adds discount snapshots
to `orders`. Existing orders receive zero discount; no sample promotions are
seeded. Back up the target database before running the migration. Rebuild the
backend/frontend, run `alembic upgrade head` using the backend image (not a seed
command), restart the API/frontend and refresh the proxy. Refresh the browser to
load the new server-supplied admin navigation.

Offer status and usage counts are shown in the admin list. Pause/enable and edit
are supported; deleting an offer is not exposed, so historical references remain.
No external voucher/payment provider or Tally accounting voucher is involved.
