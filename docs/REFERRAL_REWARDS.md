# POS referral rewards

## Purchase rewards (independent programme)

Settings also contains Purchase rewards for customers, disabled by default. Admins
set separate retail/wholesale per-bill minimums and percentages. Older shared
minimum settings apply to both types until edited. Each qualifying
completed POS bill earns direct rupee credit for the buyer, using the final paid
bill amount after quantity pricing and reward discounts. No ration card, referral,
family check or first-N limit applies to this programme. Both programmes may award
credit on the same bill, each to its own recipient and under its own settings.

Purchase credits use the shared wallet but distinct `purchase_earn` and
`purchase_earn_reversal` ledger types. Earned credit is available on later bills,
not on the same bill that earns it. Settings are snapshotted and retries cannot
duplicate an award. Returns reverse the proportionate purchase reward, or its
full amount if the remaining bill falls below its original minimum. Already spent
credits may leave a negative balance, preventing further spending until repaid by
future earnings. No historical backfill or cash reward payouts are performed.

## Referral programme

Configure under **Settings → Referral rewards** (admin only). Earning is disabled
by default; no historical credits are created. Set retailer and wholesaler rates
(0–100%) and the eligible-purchase count. Rewards are direct rupee credits:
a ₹1,000 bill at 2% earns ₹20, with no point conversion.

- A completed POS sale credits the referring mobile with a percentage of the
  referred buyer's net bill after reward discounts. The buyer's type chooses the
  rate. Only the first N reward-earning purchases qualify, across all branches.
- Both the buyer and referrer need different, uniquely registered ration cards
  before new referral rewards can be earned. Cards are compared uppercase with
  whitespace and hyphens removed. New duplicate registrations are rejected under
  the same transaction lock used for reward posting. Existing duplicate records
  cannot earn rewards, but normal purchases can continue.
- A ration card linked to earned referral rewards cannot be changed or removed
  during POS billing. Each new award snapshots both household identities. The
  eligible-purchase limit follows the buyer's household as well as their customer
  record, so a new mobile number cannot restart its allowance.
- Cards remain optional for purchases and spending previously earned credit.
  Existing balances are not removed. These checks do not verify a card against
  government records; staff must check the customer's actual card.
- Changing the referrer does not restart the buyer's counter. Refunds do not
  restore purchase eligibility. Exchanges do not create additional reward awards.
- Admins may configure a minimum qualifying bill amount under Settings. It is
  checked per completed bill after quantity pricing and reward discounts, not
  cumulatively across bills. Below-minimum purchases do not earn or consume the
  first-N allowance. Zero means no minimum; old settings default to zero. Each
  award snapshots its minimum, so later configuration changes are not retroactive.
  If a return lowers the remaining paid value below that original minimum, the
  entire associated referral award is reversed (including already spent credit).
- Rules are snapshotted with every award. Wallet balances are direct rupee
  credits; changing rates never revalues existing credit. Legacy point settings
  are ignored, and historical ledger snapshots are preserved.
- POS payment shows an editable **Reward discount to use (₹)**. Enter 0, part of
  the available balance, or enough to cover the whole bill. ₹200 credit minus ₹50
  redemption leaves ₹150. No cash payout is allowed.
- The server validates and deducts inside the sale transaction. A common
  transaction advisory lock prevents concurrent double spending. Sale idempotency
  prevents retrying the same sale from issuing/deducting rewards twice.
- Invoice item totals are net of proportionally allocated reward discounts;
  the receipt records subtotal, reward discount, net payment and allocations.
  Payment reconciliation and cashier commissions use the net item/sale amounts.
- Returns refund only the paid portion and restore the item's reward portion
  as wallet credit. Cumulative rounding makes partial returns exact. A referred
  purchase return reverses the proportionate award to its original referrer.
  If that award was already spent, the wallet can become negative: available
  spending becomes zero and future earnings offset it. Ordinary billing remains
  available. Changes to settings do not recalculate historical awards.
- Unused discount entries survive same-browser draft reloads. Switching customers
  or resuming a held bill resets the requested discount so it can be reviewed
  against the correct wallet. Holding a bill does not reserve reward funds.

This feature applies to POS, not ecommerce orders. Existing customer records,
sale receipts and historical balances are preserved by additive migration 0038.
