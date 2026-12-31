# Suppliers, supplier bills and purchases

The Purchases page follows the order of the work:

1. **Suppliers.** Add a supplier, then the products bought from them. A product can have
   several suppliers. Ordering or confirming a bill adds its products automatically.
2. **Supplier bills.** Upload a bill, check what was read and add it to stock.
3. **Purchases.** Orders waiting for goods, and everything received. An order with
   nothing received can be cancelled.

## Reading a bill

Accepted: PDF, photo or scan (JPG, PNG, WebP or a scanned PDF), Excel (.xlsx) and CSV, up to
5 MB, 40 pages and 500 lines. A file with several bills is split by bill number; at most 6
scanned pages are read at a time. Everything is read on the server with pdfplumber, OpenCV and
Tesseract. No bill is sent to an outside service. Tesseract reads printed English; handwriting
and Tamil text are not supported.

A bill needs a table with headings for the product, the quantity (or bags, or weight) and the
rate or amount. Discounts, free goods ("12+1"), GST columns, and rates per bag, kg or quintal
are understood. Buying prices are saved without GST. Freight, loading and bill-level discounts
are reported on screen but not spread over the items.

## Checking and confirming

- The supplier is found by GSTIN, then by the same name. Products are found by the name
  remembered from this supplier's last bill, SKU, or product name. Anything else is left for a
  person, with suggestions.
- Quantities are converted to the shop's unit: kg and quintal, dozens, and kg to bags when the
  product name has the bag weight ("26kg LG Brand"). A unit that is not certain is left empty.
- Every product on the bill is compared with its earlier purchases: the last price, the average
  (by quantity), the lowest price, who sold it and when. The bill shows how much more or less it
  costs than at the last prices, and each item has a price graph and a list of up to 12 purchases.
  Purchases are ordered by the date on the bill. Undone bills and goods not received do not count.
  Managers see only their own branch. All prices are per shop unit, without GST.
- Uploading changes nothing. Confirming adds the stock, records one received purchase per item,
  updates the cost price and links the products to the supplier, all or nothing.
- The same file, or the same bill number from the same supplier, cannot be added twice.
- Undo takes the goods out again and restores the earlier cost price, unless some were already
  sold, reserved or moved. A removed or undone bill stays in the database with its file.

Administrators and the branch's manager can use bills. Creating suppliers and products is for
administrators. Inventory staff can see suppliers and receive orders.

Tables (migration 0042): `supplier_products`, `supplier_item_matches`, `purchase_invoice_files`
(the original files), `purchase_invoices`, `purchase_invoice_lines`.
