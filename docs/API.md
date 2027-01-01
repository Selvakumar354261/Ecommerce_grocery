# API guide
# API guide

Interactive schemas are generated at `/api/docs`. Every path below is prefixed with `/api/v1`.

Use the same-origin cookie session. Login/register returns `{user, csrf}`. Retain the HttpOnly cookie automatically and send `X-CSRF-Token` on authenticated writes. Do not store a password or a session token in localStorage. Cart data and a local held bill are the only persistent browser business state.

For writes that create financial or stock effects, send a unique `Idempotency-Key` and retain it for retries of the same payload. Same key with changed input is a conflict. 401 means sign in; 403 means no permission or invalid session/origin; 409 means business-state/stock conflict; 422 means input validation; 503 means retry the same operation safely.

| Area | Routes |
|---|---|
| Session | POST /auth/register, POST /auth/login, GET /auth/session, GET /auth/me, POST /auth/logout |
| Browse | GET /catalogue, GET /branches |
| Checkout | POST /checkout/branches, POST /orders |
| Orders | GET /orders, GET /orders/{id}, POST /orders/{id}/transition, POST /orders/{id}/payment |
| Stock | GET /inventory?branch_id=, GET /movements?branch_id=, POST /inventory/change |
| POS | POST /sales, GET /sales?branch_id=, POST /sales/{id}/returns |
| Offers | GET /offers (public, running), GET/POST /admin/offers, PUT /admin/offers/{id}, POST /admin/offers/example, POST /admin/offers/profit (margins left by a draft), GET /admin/offers/margins, GET /admin/offers/slow-products?days=&branch_id=, GET /admin/offers/{id}/customers. POST /sales and /pos/rewards/quote accept voucher_code and skip_offer; a sale with an offer must send expected_offer_discount |
| Festive animations | GET /festival (public, today's festival or null), GET /admin/festivals, PUT /admin/festivals/{id} (admin) |
| Shifts | GET /shifts?branch_id=, POST /shifts/open, POST /shifts/{id}/close, POST /shifts/{id}/approve-close (branch manager or admin) |
| Counts | GET /stock-counts?branch_id=, POST /stock-counts, POST /stock-counts/{id}/approve or /reject |
| Transfers | GET /transfers, POST /transfers, POST /transfers/{id}/receive |
| Purchasing | GET/POST /suppliers, GET/POST /suppliers/{id}/products, DELETE /suppliers/{id}/products/{variant_id}, GET/POST /purchases, POST /purchases/order, POST /purchases/{id}/receive, POST /purchases/{id}/cancel |
| Supplier bills | POST /purchase-invoices/upload?branch_id=&filename=&supplier_id=, GET /purchase-invoices, GET /purchase-invoices/products, GET/DELETE /purchase-invoices/{id}, GET /purchase-invoices/{id}/file, GET /purchase-invoices/{id}/lines/{line}/fill?variant_id=, POST /purchase-invoices/{id}/confirm, POST /purchase-invoices/{id}/undo |
| Online shop | GET /online/branches (admin, or manager for the own branch), PUT /online/branches/{id} {"accepting_orders": true} (admin) |
| Units | GET /units (the list in pickers), GET/POST /admin/units, PUT/DELETE /admin/units/{id} (admin) |
| Expenses | GET /expenses?start=&end=&branch_id=&category=&search=&removed=, GET /expenses/summary?start=&end=&branch_id=, GET /expenses/options?branch_id=, GET /expenses/export?start=&end=&branch_id= (Excel), POST /expenses, PUT /expenses/{id}, POST /expenses/{id}/remove, GET/PUT /expenses/{id}/bill (admin, or manager for the own branch) |
| Administration | POST /admin/products, POST /admin/products/{id}/archive, PATCH /admin/variants/{id}/price, GET /admin/cost-prices, GET /admin/cost-prices/template?missing=, POST /admin/cost-prices/preview, POST /admin/cost-prices/import, POST /admin/branches, PUT /admin/branches/{id}, GET/POST /admin/users, POST /admin/users/{id}/toggle |
| Reporting | GET /admin/products/export?category=&search= (Excel in the bulk import format), GET /dashboard?branch_id=, GET /reports/sales.csv?branch_id=, GET /reports/sales/summary, /reports/sales/records and /reports/sales/export (Excel) with start=, end=, compare_start=, compare_end= and branch_id= (administrators and managers), GET /admin/audit |
| Vehicle for a delivery | GET /orders/{id}/vehicles, PUT /orders/{id}/vehicle, and `vehicle_type_id` when confirming (admin, manager). See DELIVERY_OPERATIONS.md |
| Product photos | GET /product-images/{id}/small and /large (public), GET /admin/product-images, POST/PUT /admin/products/{id}/images, DELETE /admin/products/{id}/images/{photo} (admin). GET /catalogue gives the photo numbers of each product in `images`, the main photo first |
| Readiness | GET /health |

Every catalogue product has an immutable numeric database ID and a formatted public ID such as `PRD-000001`. Every selling variant also has its own unique SKU/barcode.

## Checkout branch request

```json
{
  "method": "delivery",
  "latitude": 11.3410,
  "longitude": 77.7172,
  "items": [{"variant_id": 1, "quantity": "2"}]
}
```

Response options contain `eligible`, `recommended`, `distance_km`, `covered`, `missing`, `hours`, and `delivery_fee`. Recommendation does not reserve stock. The final order request also contains `branch_id`, `address`, `phone`, and `expected_subtotal`. Checkout locks/revalidates availability before reserving.

## POS request

```json
{
  "branch_id": 1,
  "payment_method": "cash",
  "amount_tendered": "200.00",
  "expected_subtotal": "156.00",
  "items": [{"variant_id": 1, "quantity": "2"}]
}
```

An open shift is required for the current cashier and branch. The backend calculates price from the catalogue and rejects conflicting expected totals. Receipt lines preserve their price/unit/name snapshots.

## Inventory change request

```json
{
  "branch_id": 1,
  "variant_id": 1,
  "quantity": "10",
  "kind": "receive",
  "reason": "Supplier delivery reference ABC123"
}
```

Kinds are `receive`, `damage`, `adjust_up`, `adjust_down`. Adjustment access is manager/admin only; other stock staff can receive and quarantine. Stock-count approval is the separate two-person variance flow.

## Bounded history

The UI returns the latest 200 orders/sales/movements/audit events and 100 shifts/counts per request. Catalogue and branches return the active master lists. Large installations should add server pagination and date filters before historical records exceed these operational views. CSV exports currently include all matched records; schedule large exports outside busy trading hours.
