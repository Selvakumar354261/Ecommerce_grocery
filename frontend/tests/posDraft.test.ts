import assert from 'node:assert/strict';
import test from 'node:test';
import { posDraftKey, readPOSDraft } from '../src/lib/posDraft.ts';

const customer = { customer_id: 3, mobile: '9876543210', name: 'BUYER', customer_code: 'CUS-123', address: 'Market Road' };
const draft = {
  version: 1, customer, previousCustomer: null,
  customerMobile: customer.mobile, customerName: customer.name, customerAddress: customer.address,
  cart: [{ variant_id: 12, quantity: 2.5 }], paymentMethod: 'split',
  amountTendered: '', splitCash: '100', splitCard: '', splitUpi: '150', requestKey: 'retry-existing-sale',
};
test('restores customer, quantities, payment portions and sale retry key', () => {
  assert.deepEqual(readPOSDraft(JSON.stringify(draft)), draft);
});
test('keeps a bill during customer switching', () => {
  const changing = { ...draft, customer: null, previousCustomer: customer, customerMobile: '9987654321', customerName: 'NEW BUYER' };
  assert.deepEqual(readPOSDraft(JSON.stringify(changing)), changing);
});
test('supports unfinished customer details before starting billing', () => {
  const entering = { ...draft, customer: null, cart: [], customerMobile: '987', customerName: '' };
  assert.deepEqual(readPOSDraft(JSON.stringify(entering)), entering);
});
test('cashier and branch draft storage is isolated', () => {
  assert.notEqual(posDraftKey(1, 1), posDraftKey(2, 1));
  assert.notEqual(posDraftKey(1, 1), posDraftKey(1, 2));
});
test('restores wholesale classification with the billing draft', () => {
  const wholesale = { ...draft, customerType: 'wholesaler', customer: { ...customer, customer_type: 'wholesaler' } };
  assert.deepEqual(readPOSDraft(JSON.stringify(wholesale)), wholesale);
  assert.equal(readPOSDraft(JSON.stringify({ ...draft, customerType: 'unknown' })), null);
});
test('restores ration card without losing leading zeroes', () => {
  const saved = { ...draft, rationCardNumber: '001234567890', customer: { ...customer, ration_card_number: '001234567890' } };
  assert.deepEqual(readPOSDraft(JSON.stringify(saved)), saved);
});
test('restores referral details with the correct customer', () => {
  const saved = { ...draft, isReferred: true, referredByMobile: '9876543211', customer: { ...customer, referred_by_mobile: '9876543211' } };
  assert.deepEqual(readPOSDraft(JSON.stringify(saved)), saved);
});
test('restores the editable partial reward discount', () => {
  const saved={...draft,rewardDiscount:'50.00'};
  assert.deepEqual(readPOSDraft(JSON.stringify(saved)),saved);
  assert.equal(readPOSDraft(JSON.stringify({...draft,rewardDiscount:50})),null);
});
test('ignores malformed or unsupported saved drafts safely', () => {
  for (const input of [null, '{invalid', 'null', '{}', JSON.stringify({ ...draft, version: 99 }), JSON.stringify({ ...draft, customer: { ...customer, mobile: 'bad' } }), JSON.stringify({ ...draft, cart: [{ variant_id: -1, quantity: 2 }] }), JSON.stringify({ ...draft, cart: [{ variant_id: 1, quantity: '2' }] })]) {
    assert.equal(readPOSDraft(input), null);
  }
});
test('restores an offer code and a removed offer', () => {
  const saved = { ...draft, voucherCode: 'RICE1', skipOffer: true };
  assert.deepEqual(readPOSDraft(JSON.stringify(saved)), saved);
  assert.equal(readPOSDraft(JSON.stringify({ ...draft, skipOffer: 'yes' })), null);
});
