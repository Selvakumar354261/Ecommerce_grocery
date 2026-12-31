import test from 'node:test';
import assert from 'node:assert/strict';
import { badCost, profits } from '../src/lib/profit.ts';

test('profit is shown for each selling price once a cost is known', () => {
  assert.equal(profits({ price: '390', cost_price: null }), null);
  assert.equal(profits({ price: '390', cost_price: '' }), null);
  assert.deepEqual(profits({ price: '390.00', wholesale_price: '380.00', cost_price: '318.72' }), { rows: [{ name: 'Retail', amount: 71.28, percent: 18.3 }, { name: 'Wholesale', amount: 61.28, percent: 16.1 }], losing: [] });
  assert.equal(profits({ price: '390', cost_price: '300' })!.rows.length, 1);
});

test('selling below cost is noticed, also in quantity prices', () => {
  const found = profits({ price: '100', wholesale_price: '89.99', cost_price: '90', retail_price_slabs: [{ price: '95' }, { price: '85' }], wholesale_price_slabs: [{ price: '85' }, { price: '80' }] })!;
  assert.equal(found.rows[1].amount, -0.01);
  assert.deepEqual(found.losing, [80, 85]);
});

test('a cost price may be empty but not wrong', () => {
  for (const ok of ['', ' ', '0.01', '325.21', '1000000']) assert.equal(badCost(ok), false, ok);
  for (const bad of ['0', '-1', '1.234', '1000001', 'abc']) assert.equal(badCost(bad), true, bad);
});
