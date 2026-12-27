# Cashier daily commission earnings

Cashier salary is a sales commission, not a fixed daily wage. The Cashier salary
page appears below Cashier shifts for administrators and branch managers.

- Administrators add versioned rates for an individual cashier, with a percentage
  from 0 to 100, an India-calendar effective date, and all or selected products.
- The product-specific mode accepts a separate percentage for each selected product.
  All variants of that product share its rate. Unlisted products earn zero in this
  UI mode. Existing uniform-rate versions remain valid. `product_rates` is a validated
  list of product/percentage overrides. API clients may combine overrides with a
  default percentage for other eligible products; an explicit eligible-product list
  must include every override. Duplicate or unavailable product IDs are rejected.
- The product editor loads the server-resolved current rates for the chosen cashier
  and date. Browse by stock group, search by name, edit inline, or apply a percentage
  to all matching rows (across pages). Unchecking a product removes it from the new
  rule. Hidden groups retain their existing included rates. Saving includes the
  expected prior rule ID; a stale editor must reload instead of replacing a newer
  administrator's changes. Unsaved edits require confirmation before discarding.
- "All cashiers" applies to currently active cashiers in the workspace branch
  filter (all branches when no branch is selected). Only selected product rates
  are changed for each cashier; other rates and defaults are preserved. Inactive
  cashiers and future new accounts are not changed. Mixed existing rates are
  labelled instead of picking an arbitrary cashier as the template. The backend
  resolves recipients, checks the preview fingerprint, and saves all rate versions
  in one transaction. Changed recipient membership/settings require a reload.
- The latest effective date on or before the earnings day applies. For multiple
  versions with the same effective date, the newest version wins. Versions are
  append-only. Past dates may be selected to resolve unconfigured, unconfirmed days.
- Each original POS sale item is attributed to its receipt's cashier and branch.
  Its original line total is multiplied by the percentage and rounded half-up to
  two decimals. Daily commission is the sum of those amounts. Other cashiers' sales,
  online orders, and replacement items on exchange receipts are excluded.
- Return/refund adjustments are intentionally not implemented yet. The current
  gross-original-sales basis is displayed on previews and confirmation dialogs.
  This is not net sales, profit commission, payroll tax advice, or payment processing.

Daily grouping uses Asia/Kolkata boundaries, independently of server timezone.
Today remains a preview. A completed day's earnings can be confirmed only after
all intersecting/referenced shifts are closed and approved, receipt totals
reconcile, and sales have an applicable commission rule. Attendance without sales
does not create a fixed wage. Shift approval and earnings confirmation are separate.

Administrators can confirm across branches. Managers can view/confirm only their
assigned branch and cannot configure rates. Cashier/customer/delivery accounts
cannot access payroll APIs. A user cannot confirm their own earnings.

Confirmation requires the reviewed calculation's fingerprint. Rate or shift
changes require refreshing and reviewing the preview again. Rule creation and
confirmation are serialized; a unique cashier/branch/day key and matching-request
retry handling prevent duplicate approvals. The original calculation, line details,
approver, time, rate ID and optional note are snapshotted. Later rate/refund changes
do not rewrite a confirmed record. Confirmation does not mark any amount as paid.

## Monthly view

The page opens on the current month, one card per cashier and branch, with the
commission earned, confirmed and still to confirm. "Show days" lists each day and
what is stopping it from being confirmed. "Confirm" on a card, or "Confirm all
ready days", confirms several days at once under the same rules as a single day.
A request is all-or-nothing: if any day changed since it was reviewed, none are
saved. The monthly figures use the same calculation as the daily ones. Periods are
limited to 31 days and cannot include future dates. The CSV has one row per day.

## API

- `GET /api/v1/cashier-commissions/configuration?branch_id=...`
- `POST /api/v1/cashier-commissions/rules` (administrator only)
- `GET /api/v1/cashier-commissions/rules/draft?cashier_id=...&effective_date=YYYY-MM-DD` (administrator only)
- `GET /api/v1/cashier-commissions/rules/batch-draft?effective_date=YYYY-MM-DD&branch_id=...` (administrator only)
- `POST /api/v1/cashier-commissions/rules/batch` (administrator only)
- `GET /api/v1/cashier-commissions/days?day=YYYY-MM-DD&branch_id=...`
- `GET /api/v1/cashier-commissions/summary?start=YYYY-MM-DD&end=YYYY-MM-DD&branch_id=...`
- `GET /api/v1/cashier-commissions/summary.csv` (same parameters)
- `POST /api/v1/cashier-commissions/confirm`
- `POST /api/v1/cashier-commissions/confirm-days` (`items`, each as in `/confirm`, and one `note`)

Omit branch_id for all branches as an administrator. Managers remain branch-scoped
even when it is omitted. There are no edit/delete endpoints for rules or confirmed
earnings. Add a new rate version instead. No rate is seeded or inferred.
