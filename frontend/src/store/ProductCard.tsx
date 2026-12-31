import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, IconButton, MenuItem, TextField } from "@mui/material";
import Add from "@mui/icons-material/Add";
import Remove from "@mui/icons-material/Remove";
import { money, quantity } from "../lib/api";
import { useApp } from "../lib/context";
import type { Product, Variant } from "../lib/types";
import { ProductArt } from "./ProductArt";
import { headline } from "../lib/offerText";
import { offersFor, useOffers } from "./useOffers";
import { nextQuantity, nextSaving, snapQuantity, startQuantity, unitPrice } from "./quantity";

export const inStock = (v: Variant) => Number(v.available_somewhere) >= Number(v.min_qty);
/** Items that can be bought now come first; otherwise the order is unchanged. */
export const availableFirst = (products: Product[]) => [...products].sort((a, b) => Number(b.variants.some(inStock)) - Number(a.variants.some(inStock)));
/** Imported products often have a size called just "bag" or "kg", which the price already says. */
export const sizeName = (v: Variant) => (v.label.toLowerCase() === v.unit.toLowerCase() ? "" : v.label);
/** Open on a size the customer can actually buy. */
export const firstVariant = (p: Product) => p.variants.find(inStock) || p.variants[0];

/** "Add" until the item is in the basket, then − quantity +. */
export function QuantityControl({ variant, name, large = false }: { variant: Variant; name: string; large?: boolean }) {
  const { cart, setCart, add } = useApp();
  const qty = cart.find((x) => x.variant_id === variant.id)?.quantity || 0;
  const [text, setText] = useState(String(qty));
  useEffect(() => setText(String(qty)), [qty]);
  const less = nextQuantity(variant, qty, -1), more = nextQuantity(variant, qty, 1);
  const change = (next: number) =>
    setCart(next <= 0 ? cart.filter((x) => x.variant_id !== variant.id) : cart.map((x) => (x.variant_id === variant.id ? { ...x, quantity: next } : x)));
  function commit() {
    const typed = Number(text);
    if (text.trim() === "" || typed === qty) return setText(String(qty));
    const next = typed <= 0 ? 0 : snapQuantity(variant, typed);
    setText(String(next));
    if (next !== qty) change(next);
  }
  if (!qty)
    return inStock(variant) ? (
      <Button className={"add-button" + (large ? " large" : "")} variant={large ? "contained" : "outlined"} endIcon={<Add />} aria-label={`Add ${name}, ${variant.label}`} onClick={() => add(variant.id, startQuantity(variant))}>
        {large ? "Add to cart" : "Add"}
      </Button>
    ) : (
      <span className="sold-out">Out of stock</span>
    );
  return (
    <div className={"stepper" + (large ? " large" : "")} role="group" aria-label={`Quantity of ${name}, ${variant.label}`}>
      <IconButton aria-label={less ? "Decrease quantity" : "Remove from cart"} onClick={() => change(less)}><Remove /></IconButton>
      <input
        inputMode="decimal"
        aria-label="Quantity"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      />
      <IconButton aria-label="Increase quantity" disabled={more <= qty} onClick={() => change(more)}><Add /></IconButton>
    </div>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { cart } = useApp(), offers = useOffers();
  const [selected, setSelected] = useState(() => product.variants.find((v) => cart.some((x) => x.variant_id === v.id))?.id ?? firstVariant(product)?.id);
  const v = product.variants.find((x) => x.id === selected) || product.variants[0];
  if (!v) return null;
  const qty = cart.find((x) => x.variant_id === v.id)?.quantity || 0;
  const saving = nextSaving(v, qty);
  const to = `/product/${product.id}?size=${v.id}`, offer = offersFor(offers, product, v.id)[0];
  return (
    <article className={"item-card" + (inStock(v) ? "" : " unavailable")}>
      <Link to={to} tabIndex={-1} aria-hidden="true" className="item-image"><ProductArt product={product} />{offer && <span className="item-tag">{headline(offer)}</span>}</Link>
      <Link to={to} className="item-name">{product.name}</Link>
      {product.variants.length > 1 ? (
        <TextField select fullWidth size="small" className="item-size" value={v.id} onChange={(e) => setSelected(Number(e.target.value))} slotProps={{ htmlInput: { "aria-label": `Size of ${product.name}` } }}>
          {product.variants.map((x) => <MenuItem key={x.id} value={x.id}>{x.label}</MenuItem>)}
        </TextField>
      ) : sizeName(v) && <span className="item-size-text">{v.label}</span>}
      <div className="item-price"><strong>{money(unitPrice(v, qty))}</strong><span>/{v.unit}</span></div>
      <div className="item-offer">{saving && <span>{money(saving.price)}/{v.unit} on {quantity(saving.from_qty)}+</span>}</div>
      <QuantityControl variant={v} name={product.name} />
    </article>
  );
}
