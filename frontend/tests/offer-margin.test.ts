import assert from 'node:assert/strict';
import test from 'node:test';
import { blank, dealProblem } from '../src/lib/offerText.ts';
import { probe, saferDraft, withoutLosers, type ProfitReport } from '../src/lib/offerMargin.ts';

const report = (part: Partial<ProfitReport>): ProfitReport => ({ safe: 0, loss: 1, unknown: 0, safe_values: null, losing_ids: [], rows: [], total: null, ...part });

test('a losing offer is brought down to an amount that loses nothing', () => {
  const fix = (d: Parameters<typeof saferDraft>[0], ...safe_values: (string | null)[]) => saferDraft(d, report({ safe_values }));
  const percent = fix(blank('percent'), '6.27')!;
  assert.deepEqual([percent.draft.value, percent.label], ['6.2', 'Change it to 6.2% off']);
  assert.equal(fix(blank('percent'), '0.90'), null);
  assert.deepEqual([fix(blank('fixed'), '45.80')!.draft.value, fix({ ...blank('fixed'), per_item: true }, '2.55')!.draft.value], ['45', '2.55']);
  assert.equal(fix(blank('buy_get'), '66.66')!.label, 'Change it to 66.6% off');
  assert.deepEqual([fix(blank('combo'), '340.20')!.draft.value, fix(blank('combo'), '340.00')!.label], ['341', 'Set the price to ₹340']);
  assert.deepEqual(fix(blank('tiers'), '60.00', '120.75')!.draft.tiers.map((t) => t.value), ['50', '120']);
  assert.equal(fix(blank('tiers'), '0.00', '120'), null);
  assert.equal(saferDraft(blank('percent'), report({ loss: 0 })), null);
});

test('losing products leave the offer while everything else stays', () => {
  const goods = [{ id: 1, category: 'Rice', variants: [{ id: 11 }, { id: 12 }] }, { id: 2, category: 'Rice', variants: [{ id: 21 }] }, { id: 3, category: 'Oil', variants: [{ id: 31 }] }];
  const lost = report({ losing_ids: [11] }), pick = (d: ReturnType<typeof withoutLosers>) => d && [d.chosen, d.categories, d.product_ids, d.variant_ids];
  assert.deepEqual(pick(withoutLosers(blank('percent'), lost, goods)), [true, ['Oil'], [2], [12]]);
  assert.deepEqual(pick(withoutLosers({ ...blank('percent'), chosen: true, product_ids: [1], variant_ids: [21] }, lost, goods)), [true, [], [], [12, 21]]);
  assert.equal(withoutLosers({ ...blank('percent'), chosen: true, variant_ids: [11] }, lost, goods), null);
  assert.equal(withoutLosers(blank('combo'), lost, goods), null);
});

test('profit is already shown before the amount is filled in', () => {
  const combo = { ...blank('combo'), combo: [{ product_id: 1, variant_id: null, quantity: '1' }, { product_id: 2, variant_id: null, quantity: '1' }] };
  assert.equal(dealProblem(combo), 'Enter the combo price.');
  assert.equal(probe(combo)!.bare, true);
  assert.equal(probe({ ...combo, value: '100' })!.bare, false);
  assert.equal(probe(blank('combo')), null);
  assert.equal(probe({ ...blank('percent'), chosen: true }), null);
});
