import { useMemo, useState } from "react";
import { Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, MenuItem, Stack, TextField, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";
import ArrowBack from "@mui/icons-material/ArrowBack";
import Close from "@mui/icons-material/Close";
import EditOutlined from "@mui/icons-material/EditOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import Search from "@mui/icons-material/Search";
import ShoppingCartOutlined from "@mui/icons-material/ShoppingCartOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { PageControls, useLocalPage } from "../../components/pagination";
import { billTotal } from "../../lib/bill";
import { NewProductDialog } from "../products/NewProductDialog";
import { SupplierDialog } from "./SupplierDialog";
import type { Supplier } from "./SupplierDialog";
import { day, goodsFilter, goodsName, useBranches, useGoods } from "../goods";
import type { Goods } from "../goods";

type SupplierGoods = { variant_id: number; name: string; label: string; unit: string; price: string; available: boolean; last_price: string | null; last_bought: string | null };

export function Suppliers({ branch, onUpload, chosen, setChosen }: { branch: number; onUpload: (supplier: number) => void; chosen: number | null; setChosen: (id: number | null) => void }) {
  const { user } = useApp();
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => api<Supplier[]>("/suppliers") });
  const [search, setSearch] = useState(""), [adding, setAdding] = useState(false);
  const found = useMemo(() => {
    const words = search.trim().toLowerCase();
    // Suppliers in use come first; the rest stay in name order.
    return (suppliers.data || []).filter((s) => !words || `${s.name} ${s.phone} ${s.gstin}`.toLowerCase().includes(words))
      .sort((a, b) => (b.last_purchase || "").localeCompare(a.last_purchase || "") || Number(!!b.products) - Number(!!a.products) || a.name.localeCompare(b.name));
  }, [suppliers.data, search]);
  const page = useLocalPage(found, search);
  const current = suppliers.data?.find((s) => s.id === chosen);
  if (current) return <SupplierPage key={current.id} supplier={current} branch={branch} back={() => setChosen(null)} onUpload={() => onUpload(current.id)} />;
  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2 }}>
        <TextField size="small" placeholder="Search by name, phone or GSTIN" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { "aria-label": "Search suppliers" }, input: { startAdornment: <InputAdornment position="start"><Search /></InputAdornment> } }} />
        {user?.role === "admin" && <Button variant="contained" startIcon={<Add />} onClick={() => setAdding(true)}>Add supplier</Button>}
      </Stack>
      {suppliers.isError && <Alert severity="error" action={<Button onClick={() => void suppliers.refetch()}>Retry</Button>}>Could not load suppliers.</Alert>}
      {suppliers.isPending && <Typography>Loading suppliers…</Typography>}
      {suppliers.data && !found.length && <Alert severity="info">{search ? "No supplier matches your search." : "Add your first supplier to start buying."}</Alert>}
      <div className="supplier-grid">
        {page.rows.map((s) => (
          <button key={s.id} type="button" className="supplier-card" onClick={() => setChosen(s.id)}>
            <span className="supplier-mark" aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()}</span>
            <span className="supplier-about"><strong>{s.name}</strong><small>{s.phone || s.address || "No phone yet"}</small></span>
            <span className="supplier-facts">
              <span>{s.products ? `${s.products} ${s.products === 1 ? "product" : "products"}` : "No products yet"}</span>
              {s.last_purchase && <span>Last bought {day(s.last_purchase)}</span>}
            </span>
          </button>
        ))}
      </div>
      {found.length > 10 && <PageControls pager={page.pager} />}
      {adding && <SupplierDialog start={{}} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); setChosen(id); }} />}
    </>
  );
}

function SupplierPage({ supplier, branch, back, onUpload }: { supplier: Supplier; branch: number; back: () => void; onUpload: () => void }) {
  const { user, notify } = useApp(), qc = useQueryClient(), confirmation = useConfirmDialog();
  const goods = useQuery({ queryKey: ["supplier-goods", supplier.id], queryFn: () => api<SupplierGoods[]>(`/suppliers/${supplier.id}/products`) });
  const [dialog, setDialog] = useState<"" | "edit" | "add" | "order">("");
  const buyer = user?.role === "admin" || user?.role === "manager";
  const page = useLocalPage(goods.data || []);
  async function remove(g: SupplierGoods) {
    if (!(await confirmation.ask(`Remove ${goodsName(g)} from ${supplier.name}? The product itself and past purchases stay.`, { title: "Remove from supplier", confirmLabel: "Remove" }))) return;
    try {
      await api(`/suppliers/${supplier.id}/products/${g.variant_id}`, { method: "DELETE" });
      await Promise.all([qc.invalidateQueries({ queryKey: ["supplier-goods"] }), qc.invalidateQueries({ queryKey: ["suppliers"] })]);
    } catch (e) { notify((e as Error).message); }
  }
  return (
    <div className="supplier-page">
      <Button startIcon={<ArrowBack />} onClick={back}>All suppliers</Button>
      <header>
        <span className="supplier-mark big" aria-hidden="true">{supplier.name.trim().charAt(0).toUpperCase()}</span>
        <div>
          <h2>{supplier.name}</h2>
          <p>{[supplier.phone, supplier.address, supplier.gstin && `GSTIN ${supplier.gstin}`].filter(Boolean).join(" · ") || "No contact details yet"}</p>
        </div>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {user?.role === "admin" && <Button startIcon={<EditOutlined />} onClick={() => setDialog("edit")}>Edit</Button>}
          {buyer && <Button variant="outlined" startIcon={<ShoppingCartOutlined />} disabled={!goods.data?.some((g) => g.available)} onClick={() => setDialog("order")}>Order products</Button>}
          {buyer && <Button variant="contained" startIcon={<ReceiptLongOutlined />} onClick={onUpload}>Upload bill</Button>}
        </Stack>
      </header>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
        <h3>Products from this supplier</h3>
        {buyer && <Button startIcon={<Add />} onClick={() => setDialog("add")}>Add products</Button>}
      </Stack>
      {goods.isError && <Alert severity="error" action={<Button onClick={() => void goods.refetch()}>Retry</Button>}>Could not load the products.</Alert>}
      {goods.data && !goods.data.length && <div className="supplier-empty"><p>No products yet.</p><p>Add the products you buy here, or upload a bill and they are added for you.</p></div>}
      {!!goods.data?.length && <ul className="supplier-goods">
        {page.rows.map((g) => (
          <li key={g.variant_id}>
            <div><strong>{goodsName(g)}</strong>{!g.available && <Chip size="small" label="Archived" />}<small>Sells at {money(g.price)}/{g.unit}</small></div>
            <div className="paid">{g.last_price ? <><b>{money(g.last_price)}</b><small>paid on {day(g.last_bought)}</small></> : <small>Not bought yet</small>}</div>
            {buyer && <IconButton size="small" aria-label={`Remove ${goodsName(g)}`} onClick={() => void remove(g)}><Close fontSize="small" /></IconButton>}
          </li>
        ))}
      </ul>}
      {(goods.data?.length || 0) > 10 && <PageControls pager={page.pager} />}
      {dialog === "edit" && <SupplierDialog start={{ id: supplier.id }} onClose={() => setDialog("")} onSaved={() => setDialog("")} />}
      {dialog === "add" && <AddGoods supplier={supplier} have={goods.data || []} onClose={() => setDialog("")} />}
      {dialog === "order" && <OrderGoods supplier={supplier} goods={(goods.data || []).filter((g) => g.available)} branch={branch} onClose={() => setDialog("")} />}
    </div>
  );
}

function AddGoods({ supplier, have, onClose }: { supplier: Supplier; have: SupplierGoods[]; onClose: () => void }) {
  const { user, notify } = useApp(), qc = useQueryClient();
  const all = useGoods();
  const [picked, setPicked] = useState<Goods[]>([]), [creating, setCreating] = useState(false), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const owned = new Set(have.map((g) => g.variant_id));
  async function save() {
    setBusy(true); setError("");
    try {
      await post(`/suppliers/${supplier.id}/products`, { variant_ids: picked.map((g) => g.variant_id) });
      await Promise.all([qc.invalidateQueries({ queryKey: ["supplier-goods"] }), qc.invalidateQueries({ queryKey: ["suppliers"] })]);
      notify(`${picked.length} ${picked.length === 1 ? "product" : "products"} added to ${supplier.name}.`); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm">
        <DialogTitle>Add products to {supplier.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {(error || all.isError) && <Alert severity="error">{error || "Could not load the products."}</Alert>}
            <Autocomplete multiple disableCloseOnSelect options={(all.data || []).filter((g) => !owned.has(g.variant_id))} loading={all.isPending} value={picked} onChange={(_, value) => setPicked(value)}
              inputValue={typed} onInputChange={(_, value, reason) => { if (reason !== "selectOption") setTyped(value); }}
              getOptionLabel={goodsName} getOptionKey={(g) => g.variant_id} isOptionEqualToValue={(a, b) => a.variant_id === b.variant_id} filterOptions={goodsFilter}
              renderInput={(params) => <TextField {...params} label="Search your products" helperText="Pick as many as you need" />} />
            {user?.role === "admin" && <Box><Button startIcon={<Add />} onClick={() => setCreating(true)}>Create a new product</Button></Box>}
          </Stack>
        </DialogContent>
        <DialogActions><Button disabled={busy} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !picked.length} onClick={() => void save()}>Add {picked.length || ""} {picked.length === 1 ? "product" : "products"}</Button></DialogActions>
      </Dialog>
      {creating && <NewProductDialog start={{ name: typed }} onClose={() => setCreating(false)} onSaved={(g) => { setPicked((x) => [...x, g]); setTyped(""); setCreating(false); }} />}
    </>
  );
}

function OrderGoods({ supplier, goods, branch, onClose }: { supplier: Supplier; goods: SupplierGoods[]; branch: number; onClose: () => void }) {
  const { user, notify } = useApp(), qc = useQueryClient();
  const branches = useBranches(!branch);
  const [place, setPlace] = useState(branch || user?.branch_id || 0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [rows, setRows] = useState<Record<number, { quantity: string; cost: string }>>(() => Object.fromEntries(goods.map((g) => [g.variant_id, { quantity: "", cost: g.last_price || "" }])));
  const [orderKey] = useState(key);
  const wanted = goods.filter((g) => Number(rows[g.variant_id].quantity) > 0);
  const ready = !!wanted.length && wanted.every((g) => Number(rows[g.variant_id].cost) > 0);
  const total = billTotal(wanted.map((g) => ({ ...rows[g.variant_id], variant_id: g.variant_id, skip: false, touched: true })));
  const set = (id: number, change: Partial<{ quantity: string; cost: string }>) => setRows((x) => ({ ...x, [id]: { ...x[id], ...change } }));
  async function save() {
    setBusy(true); setError("");
    try {
      await post("/purchases/order", { supplier_id: supplier.id, branch_id: place, items: wanted.map((g) => ({ variant_id: g.variant_id, quantity: rows[g.variant_id].quantity, unit_cost: rows[g.variant_id].cost })) }, orderKey);
      await qc.invalidateQueries({ queryKey: ["purchases"] });
      notify("Order saved. Stock goes up when you receive the goods."); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="md">
      <DialogTitle>Order from {supplier.name}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {!branch && !user?.branch_id && <TextField select required label="Deliver to branch" value={place || ""} onChange={(e) => setPlace(Number(e.target.value))}>{(branches.data || []).map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}</TextField>}
          <ul className="supplier-goods order">
            {goods.map((g) => (
              <li key={g.variant_id} className={Number(rows[g.variant_id].quantity) > 0 ? "on" : undefined}>
                <div><strong>{goodsName(g)}</strong><small>{g.last_price ? `Last paid ${money(g.last_price)}` : "Not bought yet"}</small></div>
                <TextField size="small" type="number" label={`Quantity (${g.unit})`} value={rows[g.variant_id].quantity} onChange={(e) => set(g.variant_id, { quantity: e.target.value })} inputProps={{ min: 0, step: "any" }} />
                <TextField size="small" type="number" label="Buying price" value={rows[g.variant_id].cost} onChange={(e) => set(g.variant_id, { cost: e.target.value })} inputProps={{ min: 0, step: 0.01 }} />
              </li>
            ))}
          </ul>
        </Stack>
      </DialogContent>
      <DialogActions><Typography sx={{ mr: "auto", pl: 2 }}>Total <strong>{money(total)}</strong></Typography><Button disabled={busy} onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !ready || !place} onClick={() => void save()}>Save order</Button></DialogActions>
    </Dialog>
  );
}
