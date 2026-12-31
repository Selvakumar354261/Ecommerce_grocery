import assert from 'node:assert/strict';
import test from 'node:test';
import { againOf, blankDraft, byDay, compared, paidBy, problemOf, shareOfSales, type Expense } from '../src/lib/expenses.ts';

const today = '2026-12-29';
const item = (part: Partial<Expense>) => ({ id: 1, branch_id: 2, category: 'Rent', amount: '500.00', spent_on: '2026-12-01', paid_to: 'Owner', note: '', method: 'cash', shift_id: 7, till: 'RAVI', ...part }) as Expense;

test('an expense needs a branch, a type, an amount and a date that has come', () => {
  const good = { ...blankDraft(1, today), category: 'Rent', amount: '500.50' };
  assert.equal(problemOf(good, today), '');
  for (const bad of [{ branch_id: 0 }, { category: ' ' }, { amount: '' }, { amount: '0' }, { amount: '1.234' }, { spent_on: '2026-12-30' }, { spent_on: '' }]) assert.notEqual(problemOf({ ...good, ...bad }, today), '', JSON.stringify(bad));
});

test('adding again uses today and never an old till', () => {
  const again = againOf(item({}), today);
  assert.deepEqual([again.spent_on, again.shift_id, again.amount, again.paid_to], [today, null, '500', 'Owner']);
  assert.deepEqual([paidBy(item({})), paidBy(item({ till: null, method: 'bank' }))], ['Cash from RAVI’s till', 'Bank transfer']);
});

test('days, shares and comparisons add up', () => {
  const days = byDay([item({ amount: '0.10' }), item({ amount: '0.20' }), item({ spent_on: '2026-11-30' })]);
  assert.deepEqual(days.map((d) => [d.day, d.items.length, d.total]), [['2026-12-01', 2, 0.3], ['2026-11-30', 1, 500]]);
  assert.deepEqual([shareOfSales(1240, 10000), shareOfSales(5, 0), shareOfSales(30000, 10000)], ['₹12.4 of every ₹100 sold', '', '₹300 of every ₹100 sold']);
  assert.equal(compared(100, 0), null);
  assert.deepEqual([compared(150, 100), compared(50, 100), compared(100, 100)!.text], [{ text: '50% more than before', more: true }, { text: '50% less than before', more: false }, 'About the same as before']);
});
