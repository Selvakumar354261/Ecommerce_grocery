import test from 'node:test';
import assert from 'node:assert/strict';
import {snapQuantity,unitPrice,nextSaving,startQuantity,nextQuantity,asksQuantity,cashOptions} from '../src/store/quantity.ts';
const loose={min_qty:'0.250',step:'0.250',max_qty:'10.000',price:'160.00',retail_price_slabs:[{from_qty:'2',price:'150.00'},{from_qty:'5',price:'140.00'},{from_qty:'50',price:'90.00'}]};
test('quantities snap to what can be sold',()=>{
  assert.equal(snapQuantity(loose,0),0.25);
  assert.equal(snapQuantity(loose,1.3),1.25);
  assert.equal(snapQuantity(loose,99),10);
  assert.equal(snapQuantity(loose,NaN),0.25);
  assert.equal(snapQuantity({min_qty:'1',step:'2',max_qty:'6'},9),5);
});
test('price breaks apply to every unit and unreachable ones are not advertised',()=>{
  assert.equal(unitPrice(loose,1.75),'160.00');
  assert.equal(unitPrice(loose,2),'150.00');
  assert.equal(nextSaving(loose,2)?.price,'140.00');
  assert.equal(nextSaving(loose,5),undefined);
  assert.equal(nextSaving({...loose,retail_price_slabs:undefined},1),undefined);
});
test('units that allow any amount are added and counted in ones',()=>{
  const bag={min_qty:'0.010',step:'0.010',max_qty:'100.000',available_somewhere:4};
  assert.equal(startQuantity(bag),1);
  assert.equal(startQuantity({...bag,available_somewhere:0.5}),0.01);
  assert.equal(nextQuantity(bag,1,1),2);
  assert.equal(nextQuantity(bag,1,-1),0);
  assert.equal(nextQuantity(bag,2.5,-1),2);
  assert.equal(nextQuantity(bag,2.5,1),3);
  assert.equal(nextQuantity(bag,100,1),100);
  assert.equal(snapQuantity(bag,2.5),2.5);
});
test('a chosen minimum and step are kept',()=>{
  assert.equal(startQuantity({...loose,available_somewhere:9}),0.25);
  assert.equal(nextQuantity(loose,0.25,1),0.5);
  assert.equal(nextQuantity(loose,0.25,-1),0);
  assert.equal(nextQuantity(loose,10,1),10);
});
test('one scan is one bag, while weighed items ask for the weight',()=>{
  const any={min_qty:'0.010',step:'0.010',max_qty:'100.000',available:'4',requires_quantity:true};
  assert.equal(asksQuantity({...any,unit:'bag'}),false);
  assert.equal(asksQuantity({...any,unit:'Tin'}),false);
  assert.equal(asksQuantity({...any,unit:'bag',available:'0.5'}),true);
  assert.equal(asksQuantity({...any,unit:'kg'}),true);
  assert.equal(asksQuantity({...any,unit:'bag',min_qty:'0.500',step:'0.500'}),true);
  assert.equal(asksQuantity({...any,unit:'pack',min_qty:'1',step:'1',requires_quantity:false}),false);
});
test('cash suggestions never fall below the bill total',()=>{
  assert.deepEqual(cashOptions(2120),[2120,2200,2500,3000]);
  assert.deepEqual(cashOptions(100),[100,500,1000]);
  assert.deepEqual(cashOptions(78.35),[78.35,80,100,500]);
});
