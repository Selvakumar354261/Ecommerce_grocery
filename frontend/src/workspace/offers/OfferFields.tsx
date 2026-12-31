import { useEffect, useMemo, useState } from "react";
import { Autocomplete, createFilterOptions, TextField } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Margin } from "./OfferProfit";
import type { Product } from "../../lib/types";

type Option = { key: string; label: string; product: number | null; size: number | null; sizes?: number[] };
export type Picked = { product_ids: number[]; variant_ids: number[] };
const some = createFilterOptions<Option>({ limit: 60 });

/** Every product, and each of its sizes when it has more than one. */
function optionsOf(catalogue: Product[]): Option[] {
  return catalogue.flatMap((p) => {
    const whole = { key: "p" + p.id, label: p.variants.length > 1 ? `${p.name} (all sizes)` : p.name, product: p.id, size: null, sizes: p.variants.map((v) => v.id) };
    return p.variants.length > 1 ? [whole, ...p.variants.map((v) => ({ key: "v" + v.id, label: `${p.name} (${v.label})`, product: null, size: v.id, sizes: [v.id] }))] : [whole];
  });
}
/** Keep what is already chosen even when it is no longer in the shop, so editing never drops it silently. */
const find = (options: Map<string, Option>, key: string, sizes: Map<number, Product>): Option => {
  const known = options.get(key);
  if (known) return known;
  const id = Number(key.slice(1)), owner = key[0] === "v" ? sizes.get(id) : undefined;
  return { key, label: owner?.name ?? "Product no longer sold", product: key[0] === "p" ? id : null, size: key[0] === "v" ? id : null };
};
/** Every choice carries its profit at normal prices. */
const choice = ({ key, ...props }: React.HTMLAttributes<HTMLLIElement> & { key?: React.Key }, o: Option) => <li key={key} {...props}><span className="offer-option"><span>{o.label}</span><Margin sizes={o.sizes ?? []} /></span></li>;
function useOptions(catalogue: Product[]) {
  return useMemo(() => {
    const options = optionsOf(catalogue);
    return { options, byKey: new Map(options.map((o) => [o.key, o])), sizes: new Map(catalogue.flatMap((p) => p.variants.map((v) => [v.id, p] as const))) };
  }, [catalogue]);
}

export function ProductsField({ label, catalogue, value, onChange }: { label: string; catalogue: Product[]; value: Picked; onChange: (value: Picked) => void }) {
  const { options, byKey, sizes } = useOptions(catalogue);
  const chosen = [...value.product_ids.map((id) => "p" + id), ...value.variant_ids.map((id) => "v" + id)].map((key) => find(byKey, key, sizes));
  return (
    <Autocomplete multiple limitTags={12} disableCloseOnSelect renderOption={choice} options={options} filterOptions={some} value={chosen} getOptionLabel={(o) => o.label} getOptionKey={(o) => o.key} isOptionEqualToValue={(a, b) => a.key === b.key}
      onChange={(_, picked) => onChange({ product_ids: picked.flatMap((o) => o.product ?? []), variant_ids: picked.flatMap((o) => o.size ?? []) })}
      renderInput={(p) => <TextField {...p} label={label} placeholder={chosen.length ? "" : "Type a product name"} />} />
  );
}

export function ProductField({ label, catalogue, product, size, onChange }: { label: string; catalogue: Product[]; product: number | null; size: number | null; onChange: (product: number | null, size: number | null) => void }) {
  const { options, byKey, sizes } = useOptions(catalogue);
  const value = product ? find(byKey, "p" + product, sizes) : size ? find(byKey, "v" + size, sizes) : null;
  return (
    <Autocomplete renderOption={choice} options={options} filterOptions={some} value={value} getOptionLabel={(o) => o.label} getOptionKey={(o) => o.key} isOptionEqualToValue={(a, b) => a.key === b.key}
      onChange={(_, o) => onChange(o?.product ?? null, o?.size ?? null)} renderInput={(p) => <TextField {...p} label={label} placeholder="Type a product name" />} />
  );
}

type Person = { mobile: string; name: string };
/** Search by name or mobile, or paste many mobile numbers at once. */
export function CustomersField({ offerId, value, onChange }: { offerId: number | null; value: string[]; onChange: (value: string[]) => void }) {
  const [text, setText] = useState(""), [search, setSearch] = useState(""), [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { const timer = setTimeout(() => setSearch(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const saved = useQuery({ queryKey: ["offer-customers", offerId], queryFn: () => api<Person[]>(`/admin/offers/${offerId}/customers`), enabled: !!offerId });
  const found = useQuery({ queryKey: ["offer-customer-search", search], queryFn: () => api<{ items: Person[] }>(`/admin/customer-directory?${new URLSearchParams({ page_size: "20", q: search })}`), enabled: search.length >= 2 });
  const known = { ...Object.fromEntries((saved.data || []).map((x) => [x.mobile, x.name])), ...names };
  function type(next: string) {
    const numbers = next.match(/(?<!\d)[6-9]\d{9}(?!\d)/g) || [];
    if (numbers.length > 1 || (numbers.length === 1 && next.trim() !== numbers[0])) { onChange([...new Set([...value, ...numbers])]); setText(""); } else setText(next);
  }
  // A full number can always be added, also before that customer's first visit.
  const people = search.length >= 2 ? found.data?.items || [] : [], typed = /^[6-9]\d{9}$/.test(text.trim()) && !people.some((x) => x.mobile === text.trim()) ? [{ mobile: text.trim(), name: "" }] : [];
  return (
    <Autocomplete multiple limitTags={12} disableCloseOnSelect filterOptions={(x) => x} options={[...people, ...typed]} value={value.map((mobile) => ({ mobile, name: known[mobile] || "" }))}
      inputValue={text} onInputChange={(_, next, reason) => { if (reason !== "reset") type(next); }}
      getOptionLabel={(x) => (x.name ? `${x.name} · ${x.mobile}` : x.mobile)} getOptionKey={(x) => x.mobile} isOptionEqualToValue={(a, b) => a.mobile === b.mobile} loading={found.isFetching}
      noOptionsText={text.trim().length < 2 ? "Type a name or mobile number" : "No customer found"}
      onChange={(_, picked) => { setNames({ ...names, ...Object.fromEntries(picked.map((x) => [x.mobile, x.name])) }); onChange(picked.map((x) => x.mobile)); }}
      renderInput={(p) => <TextField {...p} label="Customers" helperText={found.isError ? found.error.message : `${value.length} chosen. You can also paste a list of mobile numbers.`} error={found.isError} />} />
  );
}
