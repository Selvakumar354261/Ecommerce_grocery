# Retail and wholesale selling prices

Each product selling option uses one stock/selling unit and two independent prices.
The existing `variants.price` remains the retail price. `variants.wholesale_price`
stores a positive wholesale price in the same currency/unit, independently of the
buying price. No rule assumes wholesale must be lower than retail.

The manual product creation endpoint and new selling options require both prices.
The product editor and quick price dialog capture and display both. Amounts are
validated on the backend (positive, at most 1,000,000, two decimal places).

Migration 0033 adds a nullable wholesale column and does not copy retail prices into
it. Existing records and legacy Excel/Tally import paths may have an unset wholesale
price. The admin list labels this "Not set". Enter a real price rather than assuming
a wholesale discount. Older API edits that omit wholesale preserve its stored value;
explicit null cannot clear it. Price edits are audited.

POS uses the confirmed customer's retail/wholesale type. Online orders use retail
pricing. Wholesale prices and slabs are private and excluded from the public
catalogue. Original receipt prices and approved earnings are not rewritten.

## Cost price

Migration 0041 adds `variants.cost_price`: what the shop pays to buy one selling unit.
It is optional, positive, at most 1,000,000 and has two decimals. Options that have
already been received on a purchase start with the newest price paid; all others start
as "Not set". No cost is ever estimated from a selling price.

It changes in five places, each written to the activity history as `cost_price.change`:

- Products, Add/Edit product and Edit prices. Requests that omit the field keep the
  stored cost; an explicit null clears it.
- Receiving a purchase. The latest price paid replaces the previous cost.
- Confirming a supplier bill, see PURCHASES.md. Undoing the bill restores the earlier cost.
- Products, Cost prices: download the `Cost prices` workbook, fill in `new_cost_price`,
  check the preview and confirm. Empty cells are skipped. If a cost changed after the
  preview, the whole import is refused and nothing is saved.
- Bulk product import, for new products only. `cost_price` is the last column, and
  files made before it was added still import.

Only administrators see it. It is excluded from the public catalogue and from cashier,
manager, inventory and customer responses. Purchases still show their own buying price
to managers and inventory staff. A selling price below cost is shown as a loss but is
not blocked. Past sales do not store the cost at the time of sale, so reports do not
calculate profit from it.

## Quantity price slabs

Migration 0039 adds independent `retail_price_slabs` and `wholesale_price_slabs`
to each selling option, with empty defaults preserving all existing prices.
Configure them under Products, Add/Edit product. Each entry has `from_qty` and
`price`. For example, default retail 300, from 5 at 280, from 10 at 250: a line of
6 units is 6 x 280, not a progressive mixture of rates. The highest qualifying
threshold applies; below the first threshold the default price remains in force.
Quantities are per selling option, not mixed across products or receipts.

Thresholds must be positive, unique, ascending, within the selling option's limits,
and aligned with its unit precision and increment. Prices must be positive with
at most two decimals. Up to 50 thresholds per customer type are supported. Remove
all rows to return to default-only pricing. Older edits omitting slab fields retain
existing rules. The latest Excel template supports optional JSON slab lists.

The backend calculates POS quotes, online branch quotes/orders and exchange
replacement prices. Web checkout and POS request calculated line prices; Flutter
checkout already submits the backend branch quote subtotal. Exchange replacements
use the original sale customer type. Returns still use original receipt snapshots.
