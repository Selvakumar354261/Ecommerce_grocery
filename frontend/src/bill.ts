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

/** How the price moved since the last purchase, as a percentage with one decimal. */
export function priceChange(before: string | null | undefined, cost: string): number | null {
  if (!before || !(Number(before) > 0) || !(Number(cost) > 0)) return null;
  return Math.round(((Number(cost) - Number(before)) / Number(before)) * 1000) / 10;
}
