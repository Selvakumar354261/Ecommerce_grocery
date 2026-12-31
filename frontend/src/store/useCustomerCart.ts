import {useEffect,useRef,useState} from 'react';
import {api,post} from '../lib/api';
import {CART_STORAGE_KEY,normalizeCart,readCart,writeCart} from '../lib/cartStorage';
import type {CartLine,User} from '../lib/types';
type SavedCart={items:CartLine[];version:number};

export function useCustomerCart(user:User|null,authLoading:boolean,notify:(message:string)=>void){
 const [cart,setState]=useState<CartLine[]>(()=>{try{return readCart(localStorage)}catch{return []}});
 const [error,setError]=useState(''),[retry,setRetry]=useState(0);
 const current=useRef(cart),version=useRef(0),ready=useRef(false),epoch=useRef(0),queue=useRef(Promise.resolve());
 const customer=user?.role==='customer';
 function show(items:CartLine[]){const next=normalizeCart(items);current.current=next;setState(next);}
 useEffect(()=>{
  const generation=++epoch.current;let disposed=false;ready.current=false;
  if(authLoading)return;
  if(!customer){try{show(readCart(localStorage));setError('')}catch{setError('Browser storage is blocked. Guest baskets cannot be saved.')}ready.current=true;return;}
  show([]);
  async function restore(){
   try{
    let guest:CartLine[]=[];try{guest=readCart(localStorage)}catch{/* Account baskets do not require browser storage. */}
    let mergeWarning='';
    if(guest.length){
     try{
      await post<SavedCart>('/cart/merge',{items:guest},crypto.randomUUID());
      try{writeCart(localStorage,[])}catch{/* Max-quantity merging is safe to repeat. */}
     }catch(e){mergeWarning=`Your guest basket could not be merged. ${(e as Error).message} Your account basket is shown below.`;}
    }
    const result=await api<SavedCart>('/cart');
    if(disposed||generation!==epoch.current)return;
    version.current=result.version;show(result.items);ready.current=true;setError(mergeWarning);
   }catch(e){if(!disposed)setError(`Could not load your saved basket. ${(e as Error).message}`);}
  }
  void restore();return()=>{disposed=true;};
 },[user?.id,customer,authLoading,retry]);
 useEffect(()=>{
  if(customer)return;
  function sync(e:StorageEvent){if(e.key===CART_STORAGE_KEY||e.key===null)try{show(readCart(localStorage))}catch{setError('Browser storage is blocked.');}}
  window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);
 },[customer]);
 function setCart(items:CartLine[]){
  if(!ready.current){notify('Please wait for your saved basket to load, or retry loading it.');return;}
  const next=normalizeCart(items);
  if(!customer){try{writeCart(localStorage,next);setError('')}catch{setError('Your guest basket cannot be saved. Allow browser storage.')}show(next);return;}
  const generation=epoch.current;show(next);
  queue.current=queue.current.then(async()=>{
   if(generation!==epoch.current)return;
   try{
    const result=await api<SavedCart>('/cart',{method:'PUT',body:JSON.stringify({items:next,version:version.current})});
    if(generation!==epoch.current)return;
    version.current=result.version;setError('');
   }catch(e){
    if(generation!==epoch.current)return;
    // Stop queued stale replacements; never overwrite another device's basket.
    epoch.current++;ready.current=false;
    try{const latest=await api<SavedCart>('/cart');version.current=latest.version;show(latest.items);ready.current=true;
      if(JSON.stringify(normalizeCart(latest.items))===JSON.stringify(next)){setError('');return;}
    }catch{/* Preserve the visible draft while offline. */}
    setError(`Basket change was not saved. ${(e as Error).message}`);
   }
  });
 }
 function add(id:number,qty:number){
  const items=current.current,old=items.find(x=>x.variant_id===id);
  setCart(old?items.map(x=>x.variant_id===id?{...x,quantity:Number((x.quantity+qty).toFixed(3))}:x):[...items,{variant_id:id,quantity:qty}]);
  if(ready.current)notify('Added to your cart');
 }
 return {cart,setCart,add,error,reload:()=>setRetry(x=>x+1)};
}
