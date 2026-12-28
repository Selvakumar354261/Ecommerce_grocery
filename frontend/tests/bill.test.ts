import test from 'node:test';
import assert from 'node:assert/strict';
import { billProblem, billTotal, costFor, priceChange } from '../src/bill.ts';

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
  assert.equal(priceChange('950', '988'), 4);
  assert.equal(priceChange('1000', '988'), -1.2);
  assert.equal(priceChange(null, '988'), null);
});
