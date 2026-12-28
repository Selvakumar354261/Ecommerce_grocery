type Limits = { min_qty: string; step: string; max_qty: string };
type Priced = { price: string; retail_price_slabs?: { from_qty: string; price: string }[] };

/** Nearest quantity the shop can sell: within min–max and a whole number of steps above the minimum. */
export function snapQuantity(v: Limits, wanted: number): number {
  const min = Number(v.min_qty), step = Number(v.step), max = Number(v.max_qty);
  if (!Number.isFinite(wanted) || wanted <= min) return min;
  const most = Math.floor((max - min) / step + 1e-6);
  return Number((min + Math.min(most, Math.round((wanted - min) / step)) * step).toFixed(3));
}

/** Same rule as the backend: the last threshold reached prices every unit. */
export function unitPrice(v: Priced, qty: number): string {
  return (v.retail_price_slabs || []).reduce((price, slab) => (qty >= Number(slab.from_qty) ? slab.price : price), v.price);
}

/** The next cheaper price a customer can reach by buying more. */
export function nextSaving(v: Priced & Limits, qty: number) {
  const now = Number(unitPrice(v, qty));
  return (v.retail_price_slabs || []).find((s) => Number(s.from_qty) > qty && Number(s.from_qty) <= Number(v.max_qty) && Number(s.price) < now);
}

/**
 * Units such as bag or kg are imported with a 0.01 or 0.001 step, meaning "any amount".
 * The buttons then count in ones; a fraction can still be typed.
 */
const anyAmount = (v: Limits) => Number(v.step) <= 0.01 && Number(v.min_qty) < 1 && snapQuantity(v, 1) === 1;

export function startQuantity(v: Limits & { available_somewhere: number | string }): number {
  return anyAmount(v) && Number(v.available_somewhere) >= 1 ? 1 : Number(v.min_qty);
}

/** Quantity after pressing + or −; 0 means remove it from the cart. */
export function nextQuantity(v: Limits, qty: number, direction: 1 | -1): number {
  if (anyAmount(v)) {
    const next = direction > 0 ? Math.floor(qty + 1e-6) + 1 : Math.ceil(qty - 1e-6) - 1;
    return next <= 0 ? 0 : snapQuantity(v, next);
  }
  if (direction < 0 && qty <= Number(v.min_qty)) return 0;
  return snapQuantity(v, qty + direction * Number(v.step));
}

const COUNTED = new Set(["bag", "pkt", "can", "nos", "tin", "box", "bndl", "bot", "pack", "piece"]);
/** At the till: weighed items ask for a quantity; one scan of a bag or packet is simply one more. */
export function asksQuantity(v: Limits & { unit: string; available: number | string; requires_quantity: boolean }): boolean {
  return v.requires_quantity && !(COUNTED.has(v.unit.toLowerCase()) && anyAmount(v) && Number(v.available) >= 1);
}

/** Notes a customer is likely to hand over: the exact amount, then rounded up. */
export function cashOptions(total: number): number[] {
  const exact = Number(total.toFixed(2));
  return [...new Set([exact, ...[10, 100, 500, 1000].map((note) => Math.ceil(exact / note) * note)])].sort((a, b) => a - b).slice(0, 4);
}
