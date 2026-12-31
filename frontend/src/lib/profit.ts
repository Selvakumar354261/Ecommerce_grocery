type Slab = { price: string | number };
export type Prices = { price: string; wholesale_price?: string | null; cost_price?: string | null; retail_price_slabs?: Slab[]; wholesale_price_slabs?: Slab[] };

const paise = (value: string | number) => Math.round(Number(value) * 100);

/** An empty cost price is fine; anything else must be an amount the server accepts. */
export const badCost = (value: string) => value.trim() !== "" && !(Number(value) > 0 && Number(value) <= 1000000 && Math.abs(Number(value) * 100 - paise(value)) < 1e-6);

export type Profit = { name: "Retail" | "Wholesale"; amount: number; percent: number };

/** Profit on one unit at each selling price, and the quantity prices that would lose money. Null until a cost is known. */
export function profits(p: Prices): { rows: Profit[]; losing: number[] } | null {
  const cost = paise(p.cost_price || 0);
  if (!(cost > 0)) return null;
  const rows: Profit[] = [];
  for (const [name, value] of [["Retail", p.price], ["Wholesale", p.wholesale_price]] as const) {
    const price = paise(value || 0);
    if (price > 0) rows.push({ name, amount: (price - cost) / 100, percent: Math.round(((price - cost) / price) * 1000) / 10 });
  }
  const losing = [...(p.retail_price_slabs || []), ...(p.wholesale_price_slabs || [])].map((s) => paise(s.price)).filter((x) => x > 0 && x < cost).map((x) => x / 100);
  return { rows, losing: [...new Set(losing)].sort((a, b) => a - b) };
}
