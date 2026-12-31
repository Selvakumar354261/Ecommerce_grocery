import test from 'node:test';
import assert from 'node:assert/strict';
import {pageBounds} from '../src/lib/pageBounds.ts';

test('empty results keep navigation on page one with zero range',()=>{
  assert.deepEqual(pageBounds(8,25,0),{page:1,pages:1,from:0,to:0});
});
test('last partial page displays exact range',()=>{
  assert.deepEqual(pageBounds(3,25,51),{page:3,pages:3,from:51,to:51});
});
test('deletion or filtering clamps out-of-range page',()=>{
  assert.deepEqual(pageBounds(10,25,26),{page:2,pages:2,from:26,to:26});
});
test('page sizes and first/last boundaries remain valid',()=>{
  for(const size of [10,25,50,100]){
    const first=pageBounds(0,size,3199),last=pageBounds(999,size,3199);
    assert.equal(first.page,1);assert.equal(first.from,1);
    assert.equal(last.to,3199);assert.equal(last.page,Math.ceil(3199/size));
  }
});
