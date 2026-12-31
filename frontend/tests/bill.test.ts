import test from 'node:test';
import assert from 'node:assert/strict';
import { billProblem, billTotal, comparePrice, costFor } from '../src/lib/bill.ts';

const line = { variant_id: 1, skip: false, quantity: '50', cost: '988', touched: false };

test('an item says what is still missing', () => {
  assert.equal(billProblem(line), null);
  assert.equal(billProblem({ ...line, variant_id: null }), 'Choose the product');
  for (const quantity of ['', '0', '-2', 'x', '1.2345', '100001']) assert.equal(billProblem({ ...line, quantity }), 'Enter how much came in', quantity);
  for (const cost of ['', '0', '1.234']) assert.equal(billProblem({ ...line, cost }), 'Enter the buying price', cost);
  assert.equal(billProblem({ ...line, variant_id: null, skip: true }), null);
});

test('the printed amount is spread over what came in', () => {
  assert.equal(costFor('49400.00', '50'), '988.00');
  assert.equal(costFor('100', '3'), '33.33');
  for (const quantity of ['', '0', 'x']) assert.equal(costFor('100', quantity), '');
  assert.equal(billTotal([line, { ...line, skip: true }, { ...line, quantity: '' }]), 49400);
});

test('price changes since the last purchase', () => {
  const paid = (unit_cost: string) => { const one = { id: 1, date: '2026-12-01', supplier_id: 1, supplier: 'Mill', branch: 'Main', bill: '', quantity: '5', unit_cost }; return { times: 1, average: unit_cost, lowest: one, recent: [one] }; };
  assert.deepEqual(comparePrice(paid('950'), '988', '50'), { verdict: 'dearer', change: 38, percent: 4, total: 1900 });
  assert.deepEqual(comparePrice(paid('1000.10'), '988', '2.5'), { verdict: 'cheaper', change: -12.1, percent: 1.2, total: -30.25 });
  assert.equal(comparePrice(paid('988.00'), '988', '')?.verdict, 'same');
  assert.equal(comparePrice(undefined, '988', '1')?.verdict, 'first');
  assert.equal(comparePrice(paid('950'), '', '1'), null);
});
