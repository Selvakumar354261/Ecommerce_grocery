import { useEffect, useMemo, useState } from "react";
import { Button, IconButton, TextField } from "@mui/material";
import Add from "@mui/icons-material/Add";
import Remove from "@mui/icons-material/Remove";
import Close from "@mui/icons-material/Close";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import { amount, money, quantity } from "../../lib/api";
import LocalOfferOutlined from "@mui/icons-material/LocalOfferOutlined";
import type { OfferHint, Product, Variant } from "../../lib/types";
import { ProductArt } from "../../store/ProductArt";
import { nextQuantity, snapQuantity } from "../../store/quantity";
import { sizeName } from "../../store/ProductCard";
import { categoriesOf } from "../../store/StoreHeader";
import { useScroller } from "../../store/useScroller";

export type PosVariant = Variant & { priceAvailable: boolean; name: string; category: string; product: Product };
const PAGE = 48;

/** Products to tap: filter by category or words. Items in stock come first. */
export function ProductPicker({ variants, stock, inBill, search, setSearch, searchRef, disabled, onAdd }: {
  variants: PosVariant[]; stock: Map<number, number>; inBill: Map<number, number>; search: string; setSearch: (text: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>; disabled: boolean; onAdd: (v: PosVariant) => void;
}) {
  const [category, setCategory] = useState(""), [shown, setShown] = useState(PAGE);
  const categories = useMemo(() => categoriesOf(variants), [variants]);
  const { track, edges, measure, slide } = useScroller(categories.length);
  useEffect(() => setShown(PAGE), [category, search]);
  const sellable = (v: PosVariant) => v.priceAvailable && (stock.get(v.id) || 0) >= Number(v.min_qty);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  // A search looks through every category, so a forgotten filter never hides a product.
  const found = variants
    .filter((v) => (words.length ? words.every((w) => `${v.name} ${v.label} ${v.sku} ${v.category}`.toLowerCase().includes(w)) : !category || v.category === category))
    .sort((a, b) => Number(sellable(b)) - Number(sellable(a)));
  return (
    <section className="till-products" aria-label="Products">
      <TextField
        size="small" fullWidth label="Search products (F2)" value={search} inputRef={searchRef} onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") setSearch(""); if (e.key === "Enter" && words.length && found[0] && !disabled && sellable(found[0])) { e.preventDefault(); onAdd(found[0]); } }}
        slotProps={{ input: { startAdornment: <SearchOutlined sx={{ mr: 1 }} />, endAdornment: search && <IconButton size="small" aria-label="Clear search" onClick={() => setSearch("")}><Close fontSize="small" /></IconButton> } }}
      />
      {!words.length && <div className="strip-body till-categories">
        {!edges.start && <IconButton size="small" className="strip-arrow left" aria-label="Show previous categories" onClick={() => slide(-1)}><ChevronLeft /></IconButton>}
        <div className="strip-track" ref={track} onScroll={measure}>
          {["", ...categories].map((c) => <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c || "All"}</button>)}
        </div>
        {!edges.end && <IconButton size="small" className="strip-arrow right" aria-label="Show more categories" onClick={() => slide(1)}><ChevronRight /></IconButton>}
      </div>}
      <div className="till-scroll">
        {!found.length && <p className="till-empty">No products match “{search}”.</p>}
        <div className="till-grid">
          {found.slice(0, shown).map((v) => {
            const left = stock.get(v.id) || 0, count = inBill.get(v.id);
            return (
              <button type="button" key={v.id} className="till-tile" disabled={disabled || !sellable(v)} aria-label={`Add ${v.name} ${sizeName(v)}`} onClick={() => onAdd(v)}>
                <ProductArt product={{ ...v.product, variants: [v] }} />
                {!!count && <b className="till-count">{quantity(count)}</b>}
                <span className="till-name">{v.name}</span>
                {sizeName(v) && <small>{sizeName(v)}</small>}
                <strong>{v.priceAvailable ? <>{money(v.price)}<small>/{v.unit}</small></> : "Price not set"}</strong>
                <small className={left < Number(v.min_qty) ? "till-none" : ""}>{left < Number(v.min_qty) ? "Out of stock" : `${quantity(left)} ${v.unit} left`}</small>
              </button>
            );
          })}
        </div>
        {found.length > shown && <Button fullWidth sx={{ mt: 1 }} onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown})</Button>}
      </div>
    </section>
  );
}

/** Why a bill line cannot be sold, or "". `left` is undefined until stock has loaded. */
export function lineProblem(v: PosVariant, qty: number, left?: number): string {
  if (!v.priceAvailable) return "Price not set for this customer type";
  if (left !== undefined && qty > left) return `Only ${quantity(left)} ${v.unit} in stock`;
  if (qty !== snapQuantity(v, qty)) return `Sold from ${quantity(v.min_qty)} to ${quantity(v.max_qty)}, in steps of ${quantity(v.step)}`;
  return "";
}

export function BillLine({ v, qty, left, disabled, onChange }: { v: PosVariant; qty: number; left?: number; disabled: boolean; onChange: (qty: number) => void }) {
  const [text, setText] = useState(String(qty));
  useEffect(() => { setText((old) => (Number(old) === qty && old !== "" ? old : String(qty))); }, [qty]);
  const problem = lineProblem(v, qty, left);
  const less = nextQuantity(v, qty, -1), more = nextQuantity(v, qty, 1);
  return (
    <li className={"till-line" + (problem ? " wrong" : "")}>
      <div className="till-line-name"><strong>{v.name}</strong><small>{sizeName(v) && `${sizeName(v)} · `}{v.priceAvailable ? `${money(v.price)}/${v.unit}` : "—"}</small></div>
      <div className="till-stepper" role="group" aria-label={`Quantity for ${v.name}`}>
        <IconButton size="small" disabled={disabled} aria-label={less ? `Less ${v.name}` : `Remove ${v.name} from bill`} onClick={() => onChange(less)}><Remove fontSize="small" /></IconButton>
        <input inputMode="decimal" disabled={disabled} aria-label={`Quantity of ${v.name}`} aria-invalid={!!problem} value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => { const next = e.target.value.replace(/[^\d.]/g, ""); setText(next); if (Number(next) > 0) onChange(Number(next)); }}
          onBlur={() => { const next = snapQuantity(v, Number(text) > 0 ? Number(text) : qty); setText(String(next)); if (next !== qty) onChange(next); }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <IconButton size="small" disabled={disabled || more <= qty || (left !== undefined && more > left)} aria-label={`More ${v.name}`} onClick={() => onChange(more)}><Add fontSize="small" /></IconButton>
      </div>
      <strong className="till-line-total">{v.priceAvailable ? money(amount(v.price, qty)) : "—"}</strong>
      <IconButton size="small" disabled={disabled} aria-label={`Remove ${v.name}`} onClick={() => onChange(0)}><Close fontSize="small" /></IconButton>
      {problem && <p role="alert">{problem}</p>}
    </li>
  );
}

/** The offer on this bill, what is missing for a better one, and a place for a code. */
export function BillOffer({ name, saving, message, hints, code, skipped, disabled, onCode, onSkip, onAdd }: {
  name?: string | null; saving: number; message?: string; hints: OfferHint[]; code: string; skipped: boolean; disabled: boolean; onCode: (code: string) => void; onSkip: (skip: boolean) => void; onAdd: (id: number) => void;
}) {
  const [typing, setTyping] = useState(false), [text, setText] = useState("");
  function apply() { if (text.trim()) onCode(text.trim().toUpperCase()); setText(""); setTyping(false); }
  return (
    <div className="till-offer">
      <div role="status">
        {saving > 0 && <div className="till-offer-on" key={name}><LocalOfferOutlined /><span>{name}{code && <small>Code {code}</small>}</span><strong>−{money(saving)}</strong><Button size="small" color="inherit" disabled={disabled} aria-label="Remove offer" onClick={() => (code ? onCode("") : onSkip(true))}>Remove</Button></div>}
        {message && <div className="till-offer-bad"><span>{code}: {message}</span><Button size="small" color="inherit" disabled={disabled} onClick={() => onCode("")}>Remove code</Button></div>}
        {hints.map((h) => <div className="till-offer-hint" key={h.offer_name}><span>{h.text}</span>{h.variant_id && <Button size="small" disabled={disabled} aria-label={`Add for ${h.offer_name}`} onClick={() => onAdd(h.variant_id!)}>Add</Button>}</div>)}
      </div>
      {typing ? <div className="till-offer-code">
        <TextField size="small" fullWidth autoFocus label="Offer code" value={text} autoComplete="off" onChange={(e) => setText(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } if (e.key === "Escape") setTyping(false); }} slotProps={{ htmlInput: { maxLength: 40 } }} />
        <Button disabled={disabled || !text.trim()} onClick={apply}>Apply</Button>
      </div> : !code && <div className="till-offer-links">
        {skipped && <Button size="small" disabled={disabled} onClick={() => onSkip(false)}>Put the offer back</Button>}
        <Button size="small" disabled={disabled} onClick={() => setTyping(true)}>Enter offer code</Button>
      </div>}
    </div>
  );
}

/** One tap to choose; behaves as a radio group for keyboards and screen readers. */
export function Choice<T extends string>({ label, name, value, options, disabled, onChange }: { label: string; name: string; value: T; options: { value: T; label: string; icon?: React.ReactNode }[]; disabled?: boolean; onChange: (value: T) => void }) {
  return (
    <fieldset className="till-choice" disabled={disabled}>
      <legend>{label}</legend>
      <div>{options.map((o) => <label key={o.value}><input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} /><span>{o.icon}{o.label}</span></label>)}</div>
    </fieldset>
  );
}
