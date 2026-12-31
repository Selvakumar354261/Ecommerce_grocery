import { useState } from "react";
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, post } from "../../lib/api";
import { badCost } from "../../lib/profit";
import { ProfitLine } from "./CostPrices";
import type { Goods } from "../goods";
import type { Unit } from "../../lib/units";
import { NEW_UNIT, UnitDialog, newUnitItem } from "./Units";

const price = (value: string) => value.trim() !== "" && !badCost(value);

/** The few things needed to start selling something new. The rest can be added later in Products. */
export function NewProductDialog({ start, onClose, onSaved }: { start: { name?: string; unit?: string; cost?: string }; onClose: () => void; onSaved: (goods: Goods) => void }) {
  const qc = useQueryClient();
  const units = useQuery({ queryKey: ["selling-units"], queryFn: () => api<Unit[]>("/units") });
  const groups = useQuery({ queryKey: ["product-categories"], queryFn: () => api<string[]>("/admin/product-categories") });
  const [name, setName] = useState(start.name || ""), [category, setCategory] = useState(""), [unit, setUnit] = useState(start.unit || "bag"), [sku, setSku] = useState("");
  const [retail, setRetail] = useState(""), [wholesale, setWholesale] = useState(""), [cost, setCost] = useState(start.cost || "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [addingUnit, setAddingUnit] = useState(false);
  const chosen = units.data?.find((u) => u.symbol === unit);
  async function save() {
    if (!chosen) return;
    setBusy(true); setError("");
    try {
      const made = await post<{ id: number }>("/admin/products", { name: name.trim(), category: category.trim(), variants: [{
        sku: sku.trim() || `P-${Date.now().toString(36).toUpperCase()}`, label: unit, unit, price: retail, wholesale_price: wholesale, cost_price: cost.trim() || null,
        min_qty: chosen.default_min_qty, step: chosen.default_step, max_qty: chosen.default_max_qty }] });
      const all = await qc.fetchQuery({ queryKey: ["purchase-goods"], queryFn: () => api<Goods[]>("/purchase-invoices/products"), staleTime: 0 });
      void qc.invalidateQueries({ predicate: (q) => ["admin-products", "admin-product-groups", "product-categories", "catalogue"].includes(String(q.queryKey[0])) });
      const goods = all.find((g) => g.product_id === made.id);
      if (goods) onSaved(goods); else onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const field = { min: 0.01, max: 1000000, step: 0.01 };
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
      <DialogTitle>New product</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Product name" required value={name} onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 180 }} />
          <Box className="two-fields">
            <Autocomplete freeSolo options={groups.data || []} inputValue={category} onInputChange={(_, value) => setCategory(value)} renderInput={(params) => <TextField {...params} label="Stock group" required />} />
            <TextField select label="Sold by the" required value={chosen ? unit : ""} onChange={(e) => { if (e.target.value === NEW_UNIT) setAddingUnit(true); else setUnit(e.target.value); }}>{(units.data || []).map((u) => <MenuItem key={u.symbol} value={u.symbol}>{u.symbol} - {u.name}</MenuItem>)}{newUnitItem}</TextField>
            <TextField label="Retail price" required type="number" value={retail} onChange={(e) => setRetail(e.target.value)} inputProps={field} />
            <TextField label="Wholesale price" required type="number" value={wholesale} onChange={(e) => setWholesale(e.target.value)} inputProps={field} />
            <TextField label="Cost price (optional)" type="number" value={cost} onChange={(e) => setCost(e.target.value)} inputProps={field} />
            <TextField label="SKU / barcode (optional)" value={sku} onChange={(e) => setSku(e.target.value)} inputProps={{ maxLength: 60 }} helperText="Made for you when left empty" />
          </Box>
          <ProfitLine price={retail} wholesale_price={wholesale} cost_price={cost} />
        </Stack>
        {addingUnit && <UnitDialog onClose={() => setAddingUnit(false)} onSaved={(made) => setUnit(made.symbol)} />}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy || !chosen || name.trim().length < 2 || category.trim().length < 2 || !price(retail) || !price(wholesale) || badCost(cost)} onClick={() => void save()}>Add product</Button>
      </DialogActions>
    </Dialog>
  );
}
