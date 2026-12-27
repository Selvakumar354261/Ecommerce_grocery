import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryLook,look,packSize} from '../src/store/art.ts';
test('sizes are read from the way products are named',()=>{
  const size=(x:string)=>packSize(x).size;
  assert.deepEqual(['1/2kg Ragi Pkt','05 Kg Rice Bag','15 Lit Gem Tin','1Lit Gem','200Ml Velakennai','180g Ragi Noodles','20grm Sambar Thool Pkt','Rice - 26kg'].map(size),['½ kg','5 kg','15 L','1 L','200 ml','180 g','20 g','26 kg']);
  assert.deepEqual(['Loose Idly 46','3no Godhumai  thavidu','Loose Rice 38rs','Chair'].map(size),['','','','']);
});
test('categories get different drawings',()=>{
  const of=(x:string)=>{const l=categoryLook(x);return [l.pack,l.size,l.word].join('|')};
  assert.equal(of('26kg Rice'),'sack|26 kg|RICE');
  assert.equal(of('26kg Broken'),'sack|26 kg|BROKEN RICE');
  assert.equal(of('26kg Idly Rice'),'sack|26 kg|IDLY RICE');
  assert.equal(of('10 Kg Mattu Theevanam'),'sack|10 kg|CATTLE FEED');
  assert.equal(of('Mattu Theevanam'),'sack||CATTLE FEED');
  assert.equal(of('Oil'),'bottle||OIL');
  assert.equal(of('Packets'),'packet||');
  assert.equal(of('Loose Rice'),'bowl||RICE');
  assert.equal(of('Parupu & Dhaniya Mootai'),'sack||PULSES');
  assert.equal(of('Offer Products'),'gift||OFFER');
  assert.equal(of('General Sales Products'),'box||');
});
test('products follow their name before their category',()=>{
  const of=(name:string,category:string,unit:string)=>{const l=look({name,category,unit,label:unit});return l.pack+'|'+l.word};
  assert.equal(of('50kg Sugar','50kg Rice Bag','bag'),'sack|SUGAR');
  assert.equal(of('26kg Aasai Rice','26kg Rice','bag'),'sack|RICE');
  assert.equal(of('75kg Apple Brand','75kg Rice','bag'),'sack|RICE');
  assert.equal(of('26kg Broken Idly','26kg Idly Rice','kg'),'sack|IDLY RICE');
  assert.equal(of('1/2 Lit Gem Bot','Oil','can'),'bottle|OIL');
  assert.equal(of('1/2 Lit Gold Winner Pkt','Oil','pkt'),'packet|OIL');
  assert.equal(of('15kg Iso Kadalaennai Tin','Oil','Tin'),'tin|GROUNDNUT');
  assert.equal(of('5 Lit Sf Gem Can','Oil','can'),'can|SUNFLOWER');
  assert.equal(of('40kg CSR Punnaku','Mattu Theevanam','bag'),'sack|OIL CAKE');
  assert.equal(of('Losee Cholam Rice','Loose Products','kg'),'bowl|MILLET');
  assert.equal(of('Loose Annamalai','Loose Products','kg'),'bowl|');
  assert.equal(of('Chair','Offer Products','nos'),'box|');
});
