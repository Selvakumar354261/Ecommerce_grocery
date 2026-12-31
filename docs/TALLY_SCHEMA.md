# Integrated business details (revisions 0025–0026)

This revision adds storage only. It imports no XML, seeds no masters, changes no
existing stock or prices, and creates no customer accounts. Existing application
tables and operational API contracts are retained. Additional fields are now
embedded in the existing product, supplier, customer and branch forms. There is
no separate Business master details section or manual company setup workflow.

## Tables

| Table | Purpose |
| --- | --- |
| master_companies | External company identity and financial-year dates |
| master_units | Source unit symbols, formal names and decimal precision |
| master_stock_groups | Source product-group hierarchy |
| master_ledger_groups | Source accounting-group hierarchy |
| master_ledgers | Party/account masters, contact/tax metadata, bill-wise flag and credit terms |
| master_locations | Source godowns, optionally linked to an operational branch |
| master_stock_items | Source item identity, aliases, units, conversion metadata and optional operational variant link |
| master_tax_details | Dated item/group HSN and tax metadata; source rate structures can be preserved in JSON |
| master_opening_stock | Dated legacy quantities, rates and valuation, with original text for reconciliation |
| master_opening_balances | Dated signed source-ledger opening balances |
| master_voucher_types | Source voucher definitions, not transaction vouchers |

The seven source master tables have company-scoped GUID uniqueness, alteration
IDs and JSON source attributes. The company table instead uses a stable source
key. Name/mobile are not used as universal legacy identity: missing contact data
is allowed, and parties are not automatically linked or made into login users.

An item conversion stores the source numerator/denominator. Interpreting these
against Tally's base/alternate quantity conventions must be reconciled before an
importer or operational conversion uses them. Both factors must be positive,
with distinct base/alternate units. This is not automatic pack breaking or a
  replacement for operational stock conversion.

Historical opening values allow negative numbers and preserve original text.
They do not update operational `stock`, remove its nonnegative constraints, or
appear in sales/stock reports automatically. Opening dates must be supplied
explicitly. Unlocated opening-stock duplicates are prevented using PostgreSQL
NULLS NOT DISTINCT (supported by the project's PostgreSQL 17).

No tax calculator, journal posting, credit billing, outstanding-invoice settlement,
payroll, bank reconciliation or accounting reports are introduced. Foreign keys
ensure referenced masters exist. The admin service validates same-company
references, hierarchy cycles, conversion factors, dates and explicit native links.
Future imports must additionally reconcile contact matching, original sign
conventions and quantity/value interpretation before creating operational records.

## Application integration

- Products > Add/Edit product includes units, conversions, aliases, HSN, dated
  tax classifications and batch/perishable flags for each selling option.
- Stock and selling use one existing variant unit, selected once as Stock /
  selling unit. The separate stock-unit name/precision inputs are removed. The
  backend derives the linked base unit and operational precision, rejecting a
  conflicting second unit or an identical alternate unit. Historical opening
  stock in a different unit blocks relinking until reconciled; it is not converted
  or overwritten automatically.
- Purchases > Add/edit supplier includes billing address/email, GST registration,
  account group and credit terms. Select an existing supplier in this same form
  to edit it. Customer data shows these billing/credit fields inline as well.
- Branches > Add/Edit branch includes its stock-location/godown name.
- The backend creates native supporting unit/group/company records automatically
  when needed and links them in the same transaction as the existing form save.
  Public catalogue and mobile clients are not given private business metadata.
- Revision 0026 adds a nullable online-account link to party details. An online
  customer does not need an invented POS record or new login to save these fields.
- Empty omitted additional payloads leave existing links untouched. Errors roll
  back the basic form and its extra details together. Conflicting multiple linked
  records are rejected for reconciliation, never arbitrarily chosen or deleted.
- `/api/v1/admin/masters/schema`, `/options`, `/{kind}` (GET/POST) and
  `/{kind}/{id}` (PUT) are administrator-only, with CSRF protection and audit
  events. Listing is paginated, searchable by applicable name/symbol/HSN fields,
  and filtered by business profile. These technical APIs remain for compatibility;
  the generic master-management web screen and its navigation shortcuts are removed.
- Source keys/GUIDs are automatically generated for manually created masters and
  cannot be overwritten by form payloads. Future import identity handling remains
  a separate workflow; no XML import endpoint is included.
- Product master details attach to one existing variant. Location records can
  attach to a branch. Party/account records can attach to existing POS customers
  and suppliers. Linking does not silently overwrite existing names or contacts,
  change selling units/prices, create logins, or post historical balances.
- Historical opening-stock/balance and voucher-definition storage is retained,
  but no generic editing screen for these reference tables is exposed. No records
  are dropped as part of this presentation change.
- New master metadata is not exposed to the public catalogue or customer mobile
  app. Existing customer and delivery workflows retain their existing contracts.

## Applying

### Units-only initial load

Revision 0044 gives every installation the 16 standard units, so products can be imported without Tally; units that exist are not changed.

`python -m app.importers.import_units /reference/Master.xml` previews unit definitions only.
Add `--apply` to insert missing units under the automatically managed CHINNU
profile. The source must be mounted read-only. Repeated definitions are checked
for conflicts before any write; existing units are never overwritten. The loader
does not import products, ledgers or transactions. The original Tally definition
is retained in source metadata; CHINNU kg precision remains three decimal places
to preserve existing quantity behaviour. Operational stock conversion remains
separate from selecting a selling unit.

### Units the shop adds

Administrators add units in Settings > Units, or with "Add a new unit" in a product's
unit picker. They are `master_units` rows of the CHINNU profile with
`source_attributes.selling_unit = true`; no other table changes. They appear in every
picker, the import template and the stock sheets. A unit counts whole numbers only
(0 decimals) or parts (up to 3 decimals, starting at 0.25). The short name and the
counting rule are fixed once a product uses the unit; the full name can always be
changed, also for standard units. Removing takes an unused unit off the list by
clearing the mark. A second unit typed under "Alternate unit" is not a selling unit
until it is added. Pack and piece can be added back to the list and stay whole.

The stock/selling-unit dropdown loads `/api/v1/units` and shows only twelve
standard product units: bag, bndl, bot, Box, can, grm, kg, liter, milliliter, nos, pkt and
Tin. The non-product units dy, hr, Min and Point are hidden, but retained in the
database. Pack, piece and litre are also not offered unless added. Their backend
rules remain available for existing products and older API clients; existing stock
and receipt units are not renamed or converted. An old unit is shown as current
informational text in the edit form, not an extra selectable choice. New options
default to bag. Unit name and precision are validated on product
create/edit and Excel bulk import; transactional quantities use the same backend
rules for carts, POS, orders, receiving, transfers and physical counts. Pack and
piece stay whole-unit. Existing kg/litre defaults are preserved. Imported units
use their declared precision (two decimals except the zero-decimal bottle unit).
Measured units receive fractional default quantity increments; other units start
at one and can be configured within their precision. Scanner quantity entry uses
the product's measured unit or fractional minimum/increment, not a kg/litre-only
check. Mobile clients already render arbitrary unit names and use supplied
minimums/increments, so their payload format is unchanged.

The current operational database supports three quantity decimal places. Future
unit definitions above that precision (or symbols over 20 characters) are not
offered for selling, rather than silently rounded/truncated. Renaming/changing
the precision of a used native unit is blocked. No product's existing unit or
stock is rewritten when enabling the catalogue.

### Schema migrations

Back up the intended database first using the instructions in OPERATIONS.md.
Rebuild the backend image and run the migration in a controlled maintenance
window (do not run concurrent migration processes):

```powershell
docker compose build backend
docker compose run --rm --no-deps backend alembic upgrade head
docker compose up -d --no-deps backend worker
docker compose restart proxy
```

The migration does not run application seeding. Refresh Adminer after application
to see the eleven additional tables. Downgrading to 0024 drops these new tables
and any records subsequently entered in them; it is not a routine rollback once
master data is populated. It does not drop existing operational tables.
