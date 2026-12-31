/** Working out a supplier bill on screen. The server checks everything again. */
export type BillDraft = { variant_id: number | null; skip: boolean; quantity: string; cost: string; touched: boolean };

const good = (value: string, most: number, places: number) => {
  const n = Number(value), scale = 10 ** places;
  return value.trim() !== "" && n > 0 && n <= most && Math.abs(n * scale - Math.round(n * scale)) < 1e-4;
};

/** What still has to be filled in, or null when the item is ready. */
export function billProblem(line: BillDraft): string | null {
  if (line.skip) return null;
  if (!line.variant_id) return "Choose the product";
  if (!good(line.quantity, 100000, 3)) return "Enter how much came in";
  if (!good(line.cost, 1000000, 2)) return "Enter the buying price";
  return null;
}

/** Price per unit when the printed amount is spread over the quantity that came in. */
export function costFor(net: string, quantity: string): string {
  const cost = Math.round((Number(net) / Number(quantity)) * 100) / 100;
  return Number(quantity) > 0 && Number.isFinite(cost) && cost > 0 ? cost.toFixed(2) : "";
}

export const billTotal = (lines: BillDraft[]) => lines.filter((x) => !x.skip).reduce((sum, x) => sum + (Number(x.quantity) * Number(x.cost) || 0), 0);

/** An earlier purchase of a product, and all of them together. `recent` is newest first. */
export type Purchase = { id: number; date: string; supplier_id: number; supplier: string; branch: string; bill: string; quantity: string; unit_cost: string };
export type Bought = { times: number; average: string; lowest: Purchase; recent: Purchase[] };
export type Verdict = "dearer" | "cheaper" | "same" | "first";

/** This bill's price against the last one paid: per unit, in percent, and for the whole quantity. Null until a price is entered. */
export function comparePrice(past: Bought | undefined, cost: string, quantity: string): { verdict: Verdict; change: number; percent: number; total: number } | null {
  if (!(Number(cost) > 0)) return null;
  const last = Number(past?.recent[0]?.unit_cost);
  if (!(last > 0)) return { verdict: "first", change: 0, percent: 0, total: 0 };
  const change = Math.round((Number(cost) - last) * 100) / 100;
  return { verdict: change > 0 ? "dearer" : change < 0 ? "cheaper" : "same", change, percent: Math.abs(Math.round((change / last) * 1000) / 10), total: Math.round(change * (Number(quantity) || 0) * 100) / 100 };
}
