import test from 'node:test';
import assert from 'node:assert/strict';
import {addMonths,dayCount,groupTrend,addDays,monthWeeks,periodName,rangeOf,showRange} from '../src/lib/period.ts';
const today='2026-03-01';
test('quick choices follow the calendar, including short months',()=>{
  const r=(preset:any,day=today)=>Object.values(rangeOf({preset},day)).join(' ');
  assert.equal(r('yesterday'),'2026-02-28 2026-02-28');
  assert.equal(r('last7'),'2026-02-23 2026-03-01');
  assert.equal(r('month'),'2026-03-01 2026-03-01');
  assert.equal(r('lastMonth'),'2026-02-01 2026-02-28');
  assert.equal(r('lastMonth','2026-01-15'),'2025-12-01 2025-12-31');
  assert.equal(addMonths('2026-03-31',-1),'2026-02-28');
  assert.equal(dayCount({start:'2024-01-01',end:'2024-12-31'}),366);
});
test('ranges read naturally',()=>{
  assert.equal(showRange({start:'2026-12-05',end:'2026-12-05'}),'5 Dec 2026');
  assert.equal(showRange({start:'2026-12-05',end:'2026-12-12'}),'5 – 12 Dec 2026');
  assert.equal(showRange({start:'2026-11-28',end:'2026-12-04'}),'28 Nov – 4 Dec 2026');
  assert.equal(showRange({start:'2025-12-28',end:'2026-01-03'}),'28 Dec 2025 – 3 Jan 2026');
  assert.equal(periodName({preset:'last30'},today),'Last 30 days');
});
test('month view starts on Sunday and holds every day once',()=>{
  const weeks=monthWeeks('2026-12-15');
  assert.deepEqual(weeks[0],[null,null,'2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05']);
  assert.equal(weeks.flat().filter(Boolean).length,31);
  assert.ok(weeks.every(w=>w.length===7));
});
test('long periods are grouped without losing money',()=>{
  const trend=(n:number)=>Array.from({length:n},(_,i)=>({day:addDays('2026-01-01',i),pos:'10',online:'1'}));
  const shape=(n:number)=>{const g=groupTrend(trend(n));return [g.unit,g.bars.length,g.bars.reduce((s,b)=>s+b.total,0)]};
  assert.deepEqual(shape(31),['day',31,341]);
  assert.deepEqual(shape(32),['week',5,352]);
  assert.deepEqual(shape(365),['month',12,4015]);
  assert.equal(groupTrend(trend(32)).bars[4].end,'2026-02-01');
});
