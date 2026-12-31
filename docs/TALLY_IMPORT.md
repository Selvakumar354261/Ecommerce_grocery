# Fresh Tally import

`python -m app.importers.import_tally /path/Master.xml --as-of YYYY-MM-DD` is a read-only parse report.
Adding `--replace-all` deletes application data in one transaction and imports the file.
Administrator accounts alone are retained; all sessions are removed. Always back up
the application database and stop application writers first. Never use this command
for incremental synchronisation. A failure rolls back the replacement.

Every exported definition, including duplicate versions and unsupported accounting /
payroll masters, is preserved in `tally_source_records`. Ordinal zero contains the
byte-exact original file, gzip-compressed and base64 encoded. The SHA-256 identifies
the source. These records contain private business/customer information and have no
public API. This preservation is not an implementation of payroll or accounting.

Supported definitions populate the existing master tables. Products, retail-priced
variants, unambiguous mobile-based POS customers, and suppliers additionally populate
the operational tables. Duplicate mobile contacts are not automatically merged;
their individual ledgers remain available in master storage. No login accounts are
created from customer ledgers. Original names remain in source records; operational
customer display names are uppercased.

Prices use the latest non-future `Retail Customer` entry with one price tier, a
positive rate, and the same unit as the product base unit. Ambiguous prices, future
entries, other customer price levels and rates in different units are not guessed.
Unpriced/unsupported-unit products remain inactive without a fabricated variant.
The admin product list includes them with a setup-required notice.

Tally godowns are preserved as master locations, not delivery branches with invented
coordinates. Opening stock and raw rate/value fields remain in the source definition;
they are not posted as current available stock. Ledger opening balances with explicit
STARTINGFROM dates populate historical master opening balances, not sales/debts in
the checkout flow. This master file contains voucher type definitions, not sales or
purchase transactions; no historical receipts or orders are fabricated.

After import, configure real branches and reconcile/receive current stock before
selling. Inspect retained ledgers for missing/duplicate mobiles and products for
missing prices. Review the source data and business cutoff before posting opening
inventory or accounting balances.
