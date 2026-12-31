import { createFilterOptions } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { Branch } from "../lib/types";

/** One selling option, as offered when buying. */
export type Goods = { variant_id: number; product_id: number; sku: string; name: string; label: string; unit: string; price: string; last_price: string | null };

/** '26kg LG Brand', or '26kg LG Brand · 5 kg pack' when the label says more than the unit. */
export const goodsName = (g: { name: string; label: string; unit: string }) => (g.label === g.unit ? g.name : `${g.name} · ${g.label}`);
export const goodsFilter = createFilterOptions<Goods>({ limit: 50, stringify: (g) => `${g.name} ${g.label} ${g.sku}` });
export const useGoods = (enabled = true) => useQuery({ queryKey: ["purchase-goods"], queryFn: () => api<Goods[]>("/purchase-invoices/products"), enabled });
export const useBranches = (enabled = true) => useQuery({ queryKey: ["branches"], queryFn: () => api<Branch[]>("/branches"), enabled });
export const day = (value: string | null) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
