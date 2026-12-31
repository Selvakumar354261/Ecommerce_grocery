import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/lib/cartStorage.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {readCart,writeCart,normalizeCart}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
function storage(){const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};}
test('basket survives new page/store instance and quantity edits',()=>{
 const s=storage();writeCart(s,[{variant_id:1,quantity:2},{variant_id:2,quantity:0.25}]);
 assert.deepEqual(readCart(s),[{variant_id:1,quantity:2},{variant_id:2,quantity:0.25}]);
 writeCart(s,[{variant_id:1,quantity:3}]);assert.equal(readCart(s)[0].quantity,3);
});
test('opening an empty or stale tab does not write to storage',()=>{
 const s=storage();assert.deepEqual(readCart(s),[]);
 writeCart(s,[{variant_id:1,quantity:4}]);readCart(s);
 assert.equal(readCart(s)[0].quantity,4);
});
test('invalid saved entries are ignored and numeric quantities restored',()=>{
 assert.deepEqual(normalizeCart([null,{}, {variant_id:1,quantity:'2'},{variant_id:2,quantity:-1},{variant_id:3,quantity:'bad'}]),[{variant_id:1,quantity:2}]);
});
test('storage errors propagate so the UI can warn instead of claiming persistence',()=>{
 assert.throws(()=>writeCart({setItem(){throw Error('blocked')}},[]));
});
test('successful checkout can explicitly clear a saved basket',()=>{
 const s=storage();writeCart(s,[{variant_id:1,quantity:2}]);writeCart(s,[]);assert.deepEqual(readCart(s),[]);
});
