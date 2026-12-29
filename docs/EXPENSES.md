# Expenses

**Workspace > Expenses** keeps what it costs to run the shops: rent, electricity, wages,
fuel, loading, repairs and so on. Goods bought for sale belong in **Purchases**, not here,
so they are never counted twice. Administrators see every branch; managers see and change
only their own. Other staff have no access.

- Each expense has an amount, a type, a date up to today, a branch and how it was paid. The
  person paid, a note and a photo or PDF of the bill (up to 5 MB) are optional.
- **Something else** makes a new type, which is offered as a choice afterwards.
- **Add again** copies an expense with today's date, for example for monthly rent.
- The page shows the total for the chosen dates, the same number of days before them, sales,
  types, ways of payment and branches. "Left, before the cost of goods" is sales minus
  expenses. It is not the profit, because the cost of the goods sold is not taken off.
- **Download Excel** gives the expenses of the chosen dates.

## Cash from a till

If the cash came out of a cashier's open till, choose that till. The cash expected at
closing goes down by the same amount, and **Cashier shifts** shows it. An expense cannot be larger than
what the till should hold. Once the cashier has submitted the shift, its amount, date and
payment are fixed and it cannot be removed; the type, name and note can still be corrected.

## Records

Nothing is deleted. A removed expense no longer counts, but stays under **Removed** with the
reason, the person and the time. Every change is in the audit history. Salary approvals do not create an expense
by themselves; enter paid salaries under **Wages**.

Migration 0043 adds the tables `expenses` and `expense_bills`. Bills are stored in the
database, so a database backup includes them. The downgrade deletes both tables.
