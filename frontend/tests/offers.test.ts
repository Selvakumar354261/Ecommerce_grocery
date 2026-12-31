import assert from 'node:assert/strict';
import test from 'node:test';
import { blank, bodyOf, changeKind, draftOf, headline, includes, namer, problemOf, sentence, hasSeller, toggleSeller, type Draft, type Offer, type PublicOffer } from '../src/lib/offerText.ts';

const catalogue = [
  { id: 1, name: 'Ponni Rice', category: 'Rice', variants: [{ id: 11, label: '5 kg', unit: 'bag' }, { id: 12, label: '10 kg', unit: 'bag' }] },
  { id: 2, name: 'Groundnut Oil', category: 'Oil', variants: [{ id: 21, label: 'bot', unit: 'bot' }] },
];
const names = namer(catalogue);
const shown = (part: Partial<Draft>): PublicOffer => ({ ...bodyOf({ ...blank(part.discount_type!), ...part }), id: 1 }) as PublicOffer;
const say = (part: Partial<Draft>) => { const o = shown(part); return [headline(o), sentence(o, names)]; };

test('every kind of offer reads as a plain sentence', () => {
  assert.deepEqual(say({ discount_type: 'percent', value: '10', chosen: true, categories: ['Rice'], min_spend: '500', max_discount: '100' }), ['10% off', '10% off all Rice when you spend ₹500 or more on them, up to ₹100.']);
  assert.deepEqual(say({ discount_type: 'fixed', value: '50' }), ['₹50 off', '₹50 off the whole bill.']);
  assert.deepEqual(say({ discount_type: 'fixed', value: '2.5', per_item: true, chosen: true, variant_ids: [11] }), ['₹2.50 off each', '₹2.50 off every item of Ponni Rice (5 kg).']);
  assert.deepEqual(say({ discount_type: 'buy_get', chosen: true, product_ids: [1] }), ['Buy 2, get 1 free', 'Buy 2 of the same item from Ponni Rice and get 1 more free.']);
  assert.deepEqual(say({ discount_type: 'buy_get', buy_quantity: '1', value: '50', how: 'other', get_product_ids: [2], chosen: true, variant_ids: [12], max_per_bill: '1' }), ['Buy 1, get 1 at 50% off', 'Buy 1 of Ponni Rice (10 kg) and get 1 × Groundnut Oil at 50% off, up to once on a bill.']);
  assert.deepEqual(say({ discount_type: 'combo', value: '900', combo: [{ product_id: null, variant_id: 11, quantity: '1' }, { product_id: 2, variant_id: null, quantity: '2' }] }), ['Combo for ₹900', '1 × Ponni Rice (5 kg) + 2 × Groundnut Oil together for ₹900.']);
  assert.deepEqual(say({ discount_type: 'tiers' }), ['Save up to ₹150', 'Spend ₹1,000 to save ₹50 and ₹2,000 to save ₹150.']);
});

test('only the products of an offer carry it', () => {
  const [rice, oil] = catalogue;
  const sized = shown({ discount_type: 'percent', chosen: true, variant_ids: [11] });
  assert.deepEqual([includes(sized, rice), includes(sized, rice, 11), includes(sized, rice, 12), includes(sized, oil)], [true, true, false, false]);
  const gift = shown({ discount_type: 'buy_get', how: 'other', get_product_ids: [2], chosen: true, product_ids: [1] });
  assert.ok(includes(gift, rice) && includes(gift, oil));
  const combo = shown({ discount_type: 'combo', value: '1', combo: [{ product_id: 2, variant_id: null, quantity: '2' }] });
  assert.ok(!includes(combo, rice) && includes(combo, oil));
});

test('a saved offer opens with the same settings and an unnamed one is called what it does', () => {
  const draft: Draft = { ...blank('buy_get'), chosen: true, categories: ['Rice'], how: 'other', get_variant_ids: [21], max_per_bill: '3', per_customer_limit: '2', ends_at: '2027-01-14T21:00', voucher: true, code: 'RICE1' };
  const body = bodyOf(draft);
  assert.equal(body.name, 'Buy 2, get 1 free');
  assert.deepEqual(draftOf({ ...body, id: 1, uses: 0, saved: '0', state: 'active' } as Offer), draft);
  assert.equal(draftOf({ ...body, name: 'Rice week', id: 1, uses: 0, saved: '0', state: 'active' } as Offer).name, 'Rice week');
});

test('leftovers of another kind are not sent', () => {
  const body = bodyOf(changeKind({ ...blank('percent'), chosen: true, product_ids: [1], min_spend: '500', customer_mobiles: ['9876543210'] }, 'combo'));
  assert.deepEqual([body.product_ids, body.min_spend, body.customer_mobiles, body.value], [[], '0', [], '']);
});

test('says what is missing before saving', () => {
  const combo = { product_id: 1, variant_id: null, quantity: '1' };
  const cases: [Partial<Draft>, RegExp][] = [
    [{ discount_type: 'percent', value: '100' }, /1 to 99/], [{ discount_type: 'percent', chosen: true }, /at least one product/], [{ discount_type: 'buy_get', how: 'other' }, /product they get/],
    [{ discount_type: 'combo', combo: [combo], value: '5' }, /two items/], [{ discount_type: 'combo', combo: [combo, combo], value: '' }, /combo price/],
    [{ discount_type: 'tiers', tiers: [{ spend: '500', kind: 'fixed', value: '20' }, { spend: '400', kind: 'fixed', value: '30' }] }, /higher spend/], [{ discount_type: 'tiers', tiers: [{ spend: '50', kind: 'fixed', value: '50' }] }, /saves more/],
    [{ discount_type: 'percent', customer_group: 'selected' }, /one customer/], [{ discount_type: 'percent', voucher: true, code: 'A B' }, /without spaces/], [{ discount_type: 'percent', starts_at: '2027-01-02T00:00', ends_at: '2027-01-01T00:00' }, /after the start/],
  ];
  for (const [part, message] of cases) assert.match(problemOf({ ...blank(part.discount_type!), ...part }), message);
  assert.equal(problemOf(blank('percent')), '');
});

test('a slow seller goes into the offer and out again', () => {
  const seller = { product_id: 1, variant_id: 11, name: 'Ponni Rice', unit: 'bag', stock: '5', sold: '0', value: '1', since: null };
  const added = toggleSeller(blank('percent'), seller);
  assert.deepEqual([added.chosen, added.variant_ids, hasSeller(added, seller)], [true, [11], true]);
  const removed = toggleSeller(added, seller);
  assert.deepEqual([removed.chosen, removed.variant_ids], [false, []]);
  const other = { ...seller, product_id: 2, variant_id: 21 }, combo = toggleSeller(toggleSeller(blank('combo'), seller), other);
  assert.deepEqual(combo.combo.map((x) => x.variant_id), [11, 21]);
  assert.equal(toggleSeller(combo, { ...seller, product_id: 3, variant_id: 31 }).combo.length, 3);
  assert.deepEqual(toggleSeller(combo, seller).combo.map((x) => x.variant_id), [null, 21]);
});
