# Where the code lives

Code is grouped by what it does for the shop. A change to offers, for example, touches `backend/app/offers`, `backend/tests/offers` and `frontend/src/workspace/offers`.

## Server: `backend/app`

| Folder or file | What is in it |
|---|---|
| `main.py` | Starts the API and registers every route |
| `worker.py`, `seed.py`, `bootstrap.py` | Programs started on their own: expiring reservations, first data, first admin |
| `core` | Used everywhere: database connection, sign-in checks, request formats, paging, shared stock and price rules |
| `models` | Database tables. Import them with `from app.models import Product` |
| `catalogue` | Products, product photos, prices, cost prices, units, barcodes, Tally master records |
| `inventory` | Stock, adjustments, transfers, counts, bulk stock sheets |
| `purchasing` | Suppliers, purchases, reading supplier bills |
| `sales` | Billing, returns, cashier shifts, cashier salary |
| `offers` | Offers, voucher codes, profit protection |
| `orders` | Online shop, carts, online orders, their payments |
| `delivery` | Delivery people, trips, vehicles, delivery charges |
| `customers` | Customers and referral rewards |
| `staff` | Sign-in and staff accounts |
| `reports` | Dashboard, Sales & reports, Excel report, expenses |
| `settings` | Festive decorations |
| `importers` | Reading Excel files and Tally exports |

`backend/migrations` holds the database changes. `backend/tests` has one folder for each area above, and `workflows` for tests that cross several areas. `backend/tests_unit` needs no database.

## Website: `frontend/src`

| Folder | What is in it |
|---|---|
| `lib` | Rules and helpers with no screen of their own: API calls, dates, money, offers, order steps. Tested in `frontend/tests` |
| `components` | Small pieces shared by several pages |
| `styles` | Styles for the whole site. A page's own styles sit beside the page |
| `login` | Sign-in pages for customers and staff |
| `store` | The customer shop, checkout and customer orders |
| `festive` | Festive scenes and animations |
| `workspace` | The staff portal: `Operations.tsx` is the frame, `navigation.tsx` is the menu, and each menu area has its own folder |

## Phone apps: `customer-mobile-flutter/lib` and `delivery-mobile-flutter/lib`

`main.dart` starts the app, `data` talks to the server, `screens` has full pages and `widgets` has smaller pieces. The customer app also has `festive`, the moving festival scenes; their drawings in `assets/festive` are made by `frontend/scripts/festive-mobile.mjs` from the website's own.

## Adding something new

- Put it in the folder for its area, on both the server and the website, and put its test in the matching test folder.
- Move code to `core`, `lib` or `components` only when more than one area uses it.
- When adding a new test folder on the server, add it to `pythonpath` in `backend/pytest.ini`.
