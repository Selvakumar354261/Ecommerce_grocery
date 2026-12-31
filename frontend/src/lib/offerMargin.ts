/** Profit of an offer, as the server worked it out, and the one-tap ways to make a losing offer safe again. */
import { dealProblem, headline, rupees, type Draft } from "./offerText.ts";

export type ProfitRow = {
  variant_id: number; name: string; unit: string; customer: "Retail" | "Wholesale"; price: string; cost: string | null; before: string | null;
  after: string | null; after_price: string | null; profit: string | null; companion: string | null; state: "ok" | "loss" | "unknown" | "item"; quantity?: string;
};
export type ProfitReport = {
  safe: number; loss: number; unknown: number; safe_values: (string | null)[] | null; losing_ids: number[]; rows: ProfitRow[];
  total: { customer: string; usual: string; cost: string | null; pays: string; profit: string | null; percent: string | null } | null;
};
type Goods = { id: number; category: string; variants: { id: number }[] };

/** A deal that lacks only its amount can already show today's profit: the smallest discount, or a combo price nobody saves on. */
export function probe(d: Draft): { draft: Draft; bare: boolean } | null {
  if (!dealProblem(d)) return { draft: d, bare: false };
  const draft = { ...d, value: d.discount_type === "combo" ? "1000000" : "0.01" };
  return d.discount_type !== "tiers" && !dealProblem(draft) ? { draft, bare: true } : null;
}

const down = (x: number, step: number) => Number((Math.floor(x / step + 1e-9) * step).toFixed(2));

/** The same offer at the largest amount that loses nothing, or null when no useful amount is left. */
export function saferDraft(d: Draft, r: ProfitReport): { draft: Draft; label: string } | null {
  if (!r.loss || !r.safe_values) return null;
  const [first] = r.safe_values;
  if (d.discount_type === "combo") {
    const value = String(Math.ceil(Number(first)));
    return { draft: { ...d, value }, label: `Set the price to ${rupees(value)}` };
  }
  if (d.discount_type === "tiers") {
    const tiers = d.tiers.map((t, i) => {
      const most = r.safe_values![i];
      return most === null || most === undefined || Number(most) >= Number(t.value) ? t : { ...t, value: String(down(Number(most), t.kind === "percent" ? 0.1 : 1)) };
    });
    return tiers.some((t) => Number(t.value) < 1) ? null : { draft: { ...d, tiers }, label: "Lower the steps to a safe amount" };
  }
  const each = d.discount_type === "fixed" && d.per_item, value = first === null ? 0 : down(Number(first), d.discount_type === "fixed" ? (each ? 0.01 : 1) : 0.1);
  if (value < (each ? 0.1 : 1)) return null;
  const draft = { ...d, value: String(value) };
  return { draft, label: `Change it to ${headline({ discount_type: d.discount_type, value: draft.value, rules: { per_item: d.per_item, buy_quantity: d.buy_quantity, get_quantity: d.get_quantity } }).replace(/^Buy .* at /, "")}` };
}

/** The same offer without its losing products. Groups and products without a loss stay whole. */
export function withoutLosers(d: Draft, r: ProfitReport, catalogue: Goods[]): Draft | null {
  if (d.discount_type === "combo" || !r.losing_ids.length) return null;
  const bad = new Set(r.losing_ids), some = d.chosen, out = { categories: [] as string[], product_ids: [] as number[], variant_ids: [] as number[] };
  const losing = (p: Goods) => p.variants.some((v) => bad.has(v.id)), wide = new Set(some ? d.categories : catalogue.map((p) => p.category));
  const spoiled = new Set(catalogue.filter(losing).map((p) => p.category));
  out.categories = [...wide].filter((c) => !spoiled.has(c));
  for (const p of catalogue) {
    if (out.categories.includes(p.category)) continue;
    const whole = wide.has(p.category) || d.product_ids.includes(p.id);
    if (whole && !losing(p)) out.product_ids.push(p.id);
    else out.variant_ids.push(...p.variants.filter((v) => !bad.has(v.id) && (whole || d.variant_ids.includes(v.id))).map((v) => v.id));
  }
  return out.categories.length || out.product_ids.length || out.variant_ids.length ? { ...d, ...out, chosen: true } : null;
}
