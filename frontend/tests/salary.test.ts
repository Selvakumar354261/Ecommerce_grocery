import test from 'node:test';
import assert from 'node:assert/strict';
import {currentRule,describeRule,indiaDay,monthRange,recentMonths} from '../src/lib/salary.ts';
const rule=(id:number,effective_date:string,extra={})=>({id,cashier_id:1,effective_date,percentage:'5.00',product_ids:[],product_rates:[],...extra});
test('dates follow India time and never pass today',()=>{
  assert.equal(indiaDay(new Date('2026-12-31T18:30:00Z')),'2027-01-01');
  assert.deepEqual(monthRange('2026-12','2026-12-27'),{start:'2026-12-01',end:'2026-12-27'});
  assert.deepEqual(monthRange('2028-02','2028-03-01'),{start:'2028-02-01',end:'2028-02-29'});
  assert.deepEqual(recentMonths('2027-01-15',3).map(m=>m.id),['2027-01','2026-12','2026-11']);
});
test('the newest applicable rate is current',()=>{
  const rules=[rule(1,'2026-01-01'),rule(3,'2026-06-01'),rule(2,'2026-06-01'),rule(4,'2027-01-01')];
  assert.equal(currentRule(rules,1,'2026-12-27')?.id,3);
  assert.equal(currentRule(rules,1,'2025-01-01'),undefined);
});
test('rates are described in plain words',()=>{
  const rates=[{product_id:1,percentage:'2'},{product_id:2,percentage:'4.50'}];
  assert.equal(describeRule(rule(1,'')),'5% on all products');
  assert.equal(describeRule(rule(1,'',{product_ids:[1]})),'5% on 1 product');
  assert.equal(describeRule(rule(1,'',{percentage:'0',product_ids:[1,2],product_rates:rates})),'2% to 4.5% on 2 products');
  assert.equal(describeRule(rule(1,'',{product_rates:rates})),'2% to 4.5% on 2 products, 5% on the rest');
});
