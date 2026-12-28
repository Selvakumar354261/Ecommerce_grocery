# Offers and voucher codes

Open **Admin > Offers** and choose a kind of offer. Only administrators can create
or change offers; the server refuses everyone else.

| Kind | What it does |
|---|---|
| Percent off | A percentage off everything or the chosen products |
| Rupees off | An amount off once per bill, or off every item |
| Buy and get free | Buy X get Y of the same item, of any mix (cheapest counts), or of a different product. The extra items can be free or at a percentage off |
| Combo price | Two or more items together for one price |
| Spend more, save more | Up to ten spending steps, each saving rupees or a percentage |

Every offer can also be limited to:

- chosen products, single sizes, or whole product groups;
- everyone, first-time customers, retail customers, wholesale customers, or a list of
  mobile numbers;
- the counter, the online shop, or both; and chosen branches;
- start and end dates, uses per customer and uses in all;
- customers who enter a code.

The page shows the offer in one sentence and an example bill at today's prices. The
example is priced by the same code as a real bill. It warns when a combo price is not
cheaper than buying the items separately.

## Profit check

Every product in the picker and every slow seller shows its profit at normal prices. The
panel **Your profit with this offer** then lists each product with its cost, its profit now
and what the offer leaves, losses first.

- Each product is checked on the bill where it earns the least: the smallest one that gets
  the offer, at every quantity price, for the retail and wholesale prices the offer can meet.
  Online orders use retail prices.
- The goods of one offer count together. A free item is fine while the paid ones cover its cost.
  In a mixed or gift offer, the least profitable combination counts. In a combo, the size that costs most counts.
- An offer that would lose money cannot be saved while it is on; the server refuses it.
  **Change it to…** lowers it to the largest safe amount, where the product with the least
  profit only covers its cost. **Take out the losing products** keeps the rest; if the offer covered
  everything, products in new groups are then not included.
- A paused offer can always be saved, so a losing one can be paused but not switched on.
- Products without a cost price cannot be checked. They are counted and named, and do not stop the offer.
- Costs and prices can change later. The offer list then marks a running offer with "Loses money on …";
  it is not paused or reduced by itself, because customers have already been promised it.
- Referral rewards and cashier commission are not part of the check.

Costs and profit are shown to administrators only, never to cashiers or customers.

## Slow sellers

While making an offer, the page lists up to 12 products that are in stock but sell the
least, over the last 30, 60, 90 or 180 days and for the chosen branches. Counter bills, online
orders and exchanges count; returned and cancelled goods do not. Products with the smallest
share sold come first, then those with the most money in stock. A product that arrived
during the period shows its arrival date, because it had less time to sell. Tapping a product adds
it to the offer.

## How an offer is chosen

- One offer applies per bill or order. Offers never add up.
- Without a code, the server picks the automatic offer that saves the most. An entered
  code replaces it.
- The offer works on top of quantity prices and wholesale prices.
- A free or combo item must be on the bill. The cashier and the online checkout show
  "Add 1 more: it is free" when one step is missing and the item is in stock.
- Loose goods count by weight: "buy 2 get 1" on rice sold by kg means 3 kg for the price
  of 2. In a mixed offer, kilograms, litres and pieces are counted separately.
- At least INR 0.01 stays payable before rewards. Delivery charges are never discounted.
- Minimum spend counts only the products of the offer.

## At the counter

The offer appears on the bill by itself. The cashier can remove it, put it back, or
enter a code. Rewards are used after the offer. The till sends the saving it showed; if the offer has
changed since, the server answers 409 and the cashier reviews the new total. A till page
opened before an offer started therefore cannot collect the wrong amount.

The saving is shared over all items of the offer in proportion to their price. A return
gives back what was really paid for that item, so returning the paid item of a "get one
free" offer does not leave the free one at no cost. Cashier commission and purchase
rewards also use the amount really paid. Replacement items in an exchange are sold at the
normal price without offers.

## Online

Checkout behaves the same way. `POST /checkout/branches` returns `discount`,
`offer_name`, `offer_message` and `offer_hints` for each branch. The shop home page, product cards and
product pages show automatic offers that are open to everyone or to first-time customers.
Codes, counter-only offers and offers for chosen customers are never listed. The Flutter
customer app applies the same discounts at checkout through its existing screens, but it
does not list offers.

## Customers and limits

A person is recognised by mobile number, so uses per customer and "first-time customer"
count counter bills and online orders together. Guests must sign in before an offer that depends on the
customer can apply. Offer rows are locked while an order or bill is saved, so the last use
cannot be given twice. A use stays used after a cancellation or return. Changing an offer
never changes earlier bills or orders. Offers can be paused but not deleted, so history
stays readable.

## Storage and upgrade

Revision 0040 adds the new offer fields, the offer name and saving on sales and sale
items, and lets `offer_redemptions` refer to a sale or an order. Offers made before it
stay online-only. Take a database backup first. The downgrade stops if new kinds of
offers or counter uses exist, because older versions cannot hold them.
