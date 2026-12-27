export type StoredCartLine = {variant_id:number;quantity:number};
export const CART_STORAGE_KEY='grove-cart';
type CartStorage=Pick<Storage,'getItem'|'setItem'>;

export function normalizeCart(value:unknown):StoredCartLine[]{
  if(!Array.isArray(value))return [];
  const result=new Map<number,number>();
  for(const line of value){
    if(!line || typeof line!=='object')continue;
    const id=line.variant_id, quantity=Number(line.quantity);
    if(Number.isInteger(id)&&id>0&&Number.isFinite(quantity)&&quantity>0)
      result.set(id,quantity);
  }
  return [...result].map(([variant_id,quantity])=>({variant_id,quantity}));
}
export function readCart(storage:CartStorage):StoredCartLine[]{
  return normalizeCart(JSON.parse(storage.getItem(CART_STORAGE_KEY)||'[]'));
}
export function writeCart(storage:CartStorage,cart:StoredCartLine[]):void{
  storage.setItem(CART_STORAGE_KEY,JSON.stringify(cart));
}
