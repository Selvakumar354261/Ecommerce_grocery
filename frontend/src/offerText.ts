/** Offers in plain words, shared by the shop and the admin page. The server alone decides what an offer saves. */
export type Kind = "percent" | "fixed" | "buy_get" | "combo" | "tiers";
export type ComboItem = { product_id: number | null; variant_id: number | null; quantity: string };
export type Tier = { spend: string; kind: "fixed" | "percent"; value: string };
export type Rules = {
  per_item?: boolean; buy_quantity?: string; get_quantity?: string; mix?: boolean; get_product_ids?: number[]; get_variant_ids?: number[];
  max_per_bill?: number | null; combo?: ComboItem[]; tiers?: Tier[];
};
export type Group = "all" | "new" | "retailer" | "wholesaler" | "selected";
export type Channel = "both" | "counter" | "online";
/** What everyone may see of a running offer. */
export type PublicOffer = {
  id: number; name: string; discount_type: Kind; value: string | null; rules: Rules; min_spend: string; max_discount: string | null;
  categories: string[]; product_ids: number[]; variant_ids: number[]; branch_ids: number[]; customer_group: Group; ends_at: string | null;
};
export type Offer = PublicOffer & {
  code: string | null; channel: Channel; customer_mobiles: string[]; starts_at: string | null; total_limit: number | null; per_customer_limit: number | null;
  active: boolean; uses: number; saved: string; losing: number; state: "active" | "paused" | "scheduled" | "expired" | "exhausted";
};
type Size = { id: number; label: string; unit: string };
type Item = { id: number; name: string; category: string; variants: Size[] };

const number = (x: string | number) => Number(x).toLocaleString("en-IN", { maximumFractionDigits: 3 });
export const rupees = (x: string | number) => "₹" + Number(x).toLocaleString("en-IN", Number(x) % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {});
const list = (names: string[], most = 3) => {
  const shown = names.length > most + 1 ? [...names.slice(0, most), `${names.length - most} more`] : names;
  return shown.length < 2 ? shown.join("") : shown.slice(0, -1).join(", ") + " and " + shown[shown.length - 1];
};

/** Names for the products an offer mentions. */
export function namer(catalogue: Item[]) {
  const products = new Map(catalogue.map((p) => [p.id, p])), sizes = new Map(catalogue.flatMap((p) => p.variants.map((v) => [v.id, { p, v }] as const)));
  return {
    product: (id: number) => products.get(id)?.name ?? "a product no longer sold",
    size: (id: number) => {
      const found = sizes.get(id);
      if (!found) return "a product no longer sold";
      return found.p.variants.length < 2 || found.v.label.toLowerCase() === found.v.unit.toLowerCase() ? found.p.name : `${found.p.name} (${found.v.label})`;
    },
  };
}
export type Names = ReturnType<typeof namer>;

export const wholeShop = (o: Pick<PublicOffer, "discount_type" | "categories" | "product_ids" | "variant_ids">) =>
  o.discount_type !== "combo" && !o.categories.length && !o.product_ids.length && !o.variant_ids.length;

const giftNames = (o: Pick<PublicOffer, "rules">, names: Names) => [...(o.rules.get_product_ids || []).map(names.product), ...(o.rules.get_variant_ids || []).map(names.size)];
const scopeNames = (o: PublicOffer, names: Names) => [...o.categories.map((c) => `all ${c}`), ...o.product_ids.map(names.product), ...o.variant_ids.map(names.size)];

/** A few words for a ticket or a product card. */
export function headline(o: Pick<PublicOffer, "discount_type" | "value" | "rules">): string {
  const v = o.value || 0, r = o.rules;
  if (o.discount_type === "percent") return `${number(v)}% off`;
  if (o.discount_type === "fixed") return `${rupees(v)} off${r.per_item ? " each" : ""}`;
  if (o.discount_type === "buy_get") return `Buy ${number(r.buy_quantity || 0)}, get ${number(r.get_quantity || 0)} ${Number(v) === 100 ? "free" : `at ${number(v)}% off`}`;
  if (o.discount_type === "combo") return `Combo for ${rupees(v)}`;
  const last = r.tiers?.[r.tiers.length - 1];
  return last ? `Save ${r.tiers!.length > 1 ? "up to " : ""}${last.kind === "percent" ? `${number(last.value)}%` : rupees(last.value)}` : "Spend more, save more";
}

/** The deal as one sentence. */
export function sentence(o: PublicOffer, names: Names): string {
  const v = o.value || 0, r = o.rules, scope = wholeShop(o) ? "" : list(scopeNames(o, names));
  const cap = o.max_discount ? `, up to ${rupees(o.max_discount)}` : "";
  const spend = Number(o.min_spend) > 0 ? ` when you spend ${rupees(o.min_spend)} or more${scope ? " on them" : ""}` : "";
  if (o.discount_type === "percent") return `${number(v)}% off ${scope || "everything"}${spend}${cap}.`;
  if (o.discount_type === "fixed") return r.per_item ? `${rupees(v)} off every item of ${scope || "the shop"}${spend}${cap}.` : `${rupees(v)} off ${scope || "the whole bill"}${spend}.`;
  if (o.discount_type === "buy_get") {
    const reward = Number(v) === 100 ? "free" : `at ${number(v)}% off`, gifts = giftNames(o, names);
    const often = r.max_per_bill ? `, up to ${r.max_per_bill === 1 ? "once" : `${r.max_per_bill} times`} on a bill` : "";
    if (gifts.length) return `Buy ${number(r.buy_quantity || 0)} of ${scope || "any product"} and get ${number(r.get_quantity || 0)} ${gifts.length > 1 ? "of " : "× "}${list(gifts)} ${reward}${often}${cap}.`;
    return r.mix ? `Buy any ${number(r.buy_quantity || 0)} from ${scope || "the shop"} and get ${number(r.get_quantity || 0)} more ${reward}; the cheapest counts${often}${cap}.`
      : `Buy ${number(r.buy_quantity || 0)} of the same item from ${scope || "the shop"} and get ${number(r.get_quantity || 0)} more ${reward}${often}${cap}.`;
  }
  if (o.discount_type === "combo") {
    const items = (r.combo || []).map((x) => `${number(x.quantity)} × ${x.variant_id ? names.size(x.variant_id) : names.product(x.product_id!)}`);
    return `${items.join(" + ")} together for ${rupees(v)}${r.max_per_bill ? `, up to ${r.max_per_bill === 1 ? "once" : `${r.max_per_bill} times`} on a bill` : ""}.`;
  }
  const steps = (r.tiers || []).map((t) => `${rupees(t.spend)} to save ${t.kind === "percent" ? `${number(t.value)}%` : rupees(t.value)}`);
  return `Spend ${list(steps, 9)}${scope ? `, on ${scope}` : ""}${cap}.`;
}

export const groupText: Record<Group, string> = { all: "Everyone", new: "New customers", retailer: "Retail customers", wholesaler: "Wholesale customers", selected: "Chosen customers" };
export const channelText: Record<Channel, string> = { both: "Counter and online", counter: "Counter only", online: "Online only" };

/** Does this product, or this one size of it, belong to the offer? Whole-shop offers match everything. */
export function includes(o: PublicOffer, product: Pick<Item, "id" | "category"> & { variants: { id: number }[] }, size?: number): boolean {
  const sizes = size === undefined ? product.variants.map((v) => v.id) : [size], has = (ids: number[] = []) => sizes.some((x) => ids.includes(x)), r = o.rules;
  if (o.discount_type === "combo") return (r.combo || []).some((x) => x.product_id === product.id || (x.variant_id !== null && sizes.includes(x.variant_id)));
  return wholeShop(o) || o.categories.includes(product.category) || o.product_ids.includes(product.id) || has(o.variant_ids) || !!r.get_product_ids?.includes(product.id) || has(r.get_variant_ids);
}

/* ---- The form ---- */
export type Draft = Omit<Offer, "id" | "uses" | "saved" | "losing" | "state" | "value" | "max_discount" | "starts_at" | "ends_at" | "total_limit" | "per_customer_limit" | "code" | "rules"> & {
  value: string; max_discount: string; starts_at: string; ends_at: string; total_limit: string; per_customer_limit: string; code: string; voucher: boolean; chosen: boolean;
  per_item: boolean; buy_quantity: string; get_quantity: string; how: "same" | "mix" | "other"; get_product_ids: number[]; get_variant_ids: number[]; max_per_bill: string; combo: ComboItem[]; tiers: Tier[];
};

const usual: Record<Kind, string> = { percent: "10", fixed: "50", buy_get: "100", combo: "", tiers: "" };
export const blank = (kind: Kind): Draft => ({
  name: "", discount_type: kind, value: usual[kind], min_spend: "", max_discount: "", categories: [], product_ids: [], variant_ids: [], chosen: false, branch_ids: [],
  customer_group: "all", customer_mobiles: [], channel: "both", code: "", voucher: false, starts_at: "", ends_at: "", total_limit: "", per_customer_limit: "", active: true,
  per_item: false, buy_quantity: "2", get_quantity: "1", how: "same", get_product_ids: [], get_variant_ids: [], max_per_bill: "",
  combo: [{ product_id: null, variant_id: null, quantity: "1" }, { product_id: null, variant_id: null, quantity: "1" }], tiers: [{ spend: "1000", kind: "fixed", value: "50" }, { spend: "2000", kind: "fixed", value: "150" }],
});
/** Another kind keeps everything except the numbers that mean something else there. */
export const changeKind = (d: Draft, kind: Kind): Draft => (kind === d.discount_type ? d : { ...d, discount_type: kind, value: usual[kind], max_discount: "", min_spend: "", max_per_bill: "" });

const clock = (value: string | null) => { if (!value) return ""; const d = new Date(value); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const tidy = (x: string | null | undefined) => (x == null ? "" : String(Number(x)));
export function draftOf(o: Offer): Draft {
  const start = blank(o.discount_type), r = o.rules;
  return {
    // An automatic name stays automatic, so it follows a changed price or quantity.
    ...start, name: o.name === headline(o) ? "" : o.name, value: tidy(o.value), min_spend: Number(o.min_spend) ? tidy(o.min_spend) : "", max_discount: tidy(o.max_discount), categories: o.categories, product_ids: o.product_ids, variant_ids: o.variant_ids,
    chosen: !wholeShop(o), branch_ids: o.branch_ids, customer_group: o.customer_group, customer_mobiles: o.customer_mobiles, channel: o.channel, code: o.code || "", voucher: !!o.code,
    starts_at: clock(o.starts_at), ends_at: clock(o.ends_at), total_limit: tidy(o.total_limit?.toString()), per_customer_limit: tidy(o.per_customer_limit?.toString()), active: o.active,
    per_item: !!r.per_item, buy_quantity: r.buy_quantity ? tidy(r.buy_quantity) : start.buy_quantity, get_quantity: r.get_quantity ? tidy(r.get_quantity) : start.get_quantity,
    how: r.get_product_ids?.length || r.get_variant_ids?.length ? "other" : r.mix ? "mix" : "same", get_product_ids: r.get_product_ids || [], get_variant_ids: r.get_variant_ids || [], max_per_bill: tidy(r.max_per_bill?.toString()),
    combo: r.combo?.length ? r.combo.map((x) => ({ ...x, quantity: tidy(x.quantity) })) : start.combo, tiers: r.tiers?.length ? r.tiers.map((x) => ({ ...x, spend: tidy(x.spend), value: tidy(x.value) })) : start.tiers,
  };
}

/** A slow seller goes into the offer as its only size, or as this one size. */
export type SlowSeller = { product_id: number; variant_id: number; name: string; unit: string; stock: string; sold: string; value: string; since: string | null };
const same = (x: { product_id: number | null; variant_id: number | null }, s: SlowSeller) => x.variant_id === s.variant_id || x.product_id === s.product_id;
export const hasSeller = (d: Draft, s: SlowSeller) => (d.discount_type === "combo" ? d.combo.some((x) => same(x, s)) : d.chosen && (d.product_ids.includes(s.product_id) || d.variant_ids.includes(s.variant_id)));
export function toggleSeller(d: Draft, s: SlowSeller): Draft {
  const empty = { product_id: null, variant_id: null, quantity: "1" };
  if (d.discount_type === "combo") {
    if (hasSeller(d, s)) return { ...d, combo: d.combo.map((x) => (same(x, s) ? empty : x)) };
    const free = d.combo.findIndex((x) => !x.product_id && !x.variant_id), line = { ...empty, variant_id: s.variant_id };
    if (free >= 0) return { ...d, combo: d.combo.map((x, i) => (i === free ? { ...line, quantity: x.quantity } : x)) };
    return d.combo.length < 10 ? { ...d, combo: [...d.combo, line] } : d;
  }
  if (hasSeller(d, s)) {
    const product_ids = d.product_ids.filter((x) => x !== s.product_id), variant_ids = d.variant_ids.filter((x) => x !== s.variant_id);
    return { ...d, product_ids, variant_ids, chosen: !!(product_ids.length || variant_ids.length || d.categories.length) };
  }
  // Choosing the first product turns an offer on everything into one on chosen products.
  return { ...d, ...(d.chosen ? {} : { categories: [], product_ids: [] }), chosen: true, variant_ids: [...(d.chosen ? d.variant_ids : []), s.variant_id] };
}

/** What is sent to the server. Without a name, the offer is called what it does. */
export function bodyOf(d: Draft) {
  const kind = d.discount_type, scoped = d.chosen && kind !== "combo", other = d.how === "other", often = d.max_per_bill ? Number(d.max_per_bill) : null;
  const rules: Rules = kind === "fixed" ? { per_item: d.per_item }
    : kind === "buy_get" ? { buy_quantity: d.buy_quantity, get_quantity: d.get_quantity, mix: d.how === "mix", get_product_ids: other ? d.get_product_ids : [], get_variant_ids: other ? d.get_variant_ids : [], max_per_bill: often }
    : kind === "combo" ? { combo: d.combo, max_per_bill: often } : kind === "tiers" ? { tiers: d.tiers } : {};
  const value = kind === "tiers" ? null : d.value, stamp = (x: string) => (x ? new Date(x).toISOString() : null);
  return {
    name: d.name.trim() || headline({ discount_type: kind, value, rules }), code: d.voucher ? d.code.trim() : null, discount_type: kind, value, rules, channel: d.channel, customer_group: d.customer_group,
    customer_mobiles: d.customer_group === "selected" ? d.customer_mobiles : [], min_spend: kind === "percent" || kind === "fixed" ? d.min_spend || "0" : "0", max_discount: d.max_discount || null, branch_ids: d.branch_ids,
    categories: scoped ? d.categories : [], product_ids: scoped ? d.product_ids : [], variant_ids: scoped ? d.variant_ids : [], starts_at: stamp(d.starts_at), ends_at: stamp(d.ends_at),
    total_limit: d.total_limit ? Number(d.total_limit) : null, per_customer_limit: d.per_customer_limit ? Number(d.per_customer_limit) : null, active: d.active,
  };
}

/** What still stops the deal itself from working, or "". */
export function dealProblem(d: Draft): string {
  const good = (x: string) => Number(x) > 0, kind = d.discount_type;
  if (kind === "percent" && (!good(d.value) || Number(d.value) > 99)) return "Enter a discount from 1 to 99%.";
  if (kind === "fixed" && !good(d.value)) return "Enter how many rupees to take off.";
  if (kind === "buy_get") {
    if (!good(d.buy_quantity) || !good(d.get_quantity)) return "Enter how many to buy and how many they get.";
    if (!good(d.value) || Number(d.value) > 100) return "Enter a discount from 1 to 100% for the extra items.";
    if (d.how === "other" && !d.get_product_ids.length && !d.get_variant_ids.length) return "Choose the product they get.";
  }
  if (kind === "combo") {
    if (d.combo.some((x) => !x.product_id && !x.variant_id)) return "Choose a product on every combo line.";
    if (d.combo.some((x) => !good(x.quantity))) return "Enter a quantity on every combo line.";
    if (d.combo.length === 1 && Number(d.combo[0].quantity) <= 1) return "A combo needs at least two items.";
    if (!good(d.value)) return "Enter the combo price.";
  }
  if (kind === "tiers") {
    if (d.tiers.some((t) => !good(t.spend) || !good(t.value))) return "Fill in every spending step.";
    if (d.tiers.some((t, i) => i > 0 && Number(t.spend) <= Number(d.tiers[i - 1].spend))) return "Each step must need a higher spend than the one before.";
    if (d.tiers.some((t) => (t.kind === "percent" ? Number(t.value) > 99 : Number(t.value) >= Number(t.spend)))) return "A step saves more than it should. Check its numbers.";
  }
  if (kind !== "combo" && d.chosen && !d.categories.length && !d.product_ids.length && !d.variant_ids.length) return "Choose at least one product or group, or pick “Everything”.";
  return "";
}
export function problemOf(d: Draft): string {
  if (dealProblem(d)) return dealProblem(d);
  if (d.customer_group === "selected" && !d.customer_mobiles.length) return "Choose at least one customer.";
  if (d.voucher && !/^[A-Za-z0-9_-]{3,40}$/.test(d.code.trim())) return "Enter a code of 3 to 40 letters or numbers, without spaces.";
  if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) return "The end must be after the start.";
  return "";
}

/** Limits worth telling, each a few words. */
export function conditions(o: Pick<Offer, "customer_group" | "channel" | "branch_ids" | "code" | "starts_at" | "ends_at" | "total_limit" | "per_customer_limit" | "customer_mobiles">, branch: (id: number) => string): string[] {
  const day = (x: string) => new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return [
    o.customer_group === "selected" ? `${o.customer_mobiles.length} chosen ${o.customer_mobiles.length === 1 ? "customer" : "customers"}` : groupText[o.customer_group],
    channelText[o.channel], o.branch_ids.length ? list(o.branch_ids.map(branch), 2) : "All branches",
    o.starts_at || o.ends_at ? [o.starts_at && `From ${day(o.starts_at)}`, o.ends_at && `${o.starts_at ? "to" : "Until"} ${day(o.ends_at)}`].filter(Boolean).join(" ") : "No end date",
    ...(o.per_customer_limit ? [`${o.per_customer_limit} per customer`] : []), ...(o.total_limit ? [`${o.total_limit} uses in all`] : []),
  ];
}
