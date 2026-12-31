import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, quantity } from "../../lib/api";
import { useApp } from "../../lib/context";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { usePagedList } from "../../components/pagination";
import { DataTable, Heading, Status } from "../shared";
import { SupplierBills } from "./SupplierBills";
import { Suppliers } from "./Suppliers";
import type { Supplier } from "./SupplierDialog";
import "./purchases.css";

export type Purchase = {
  id: number;
  branch_name: string;
  name: string;
  supplier: string;
  quantity: string;
  received: string;
  unit_cost: string;
  selling_price: string;
  profit_per_unit: string;
  margin_percent: string;
  status: string;
};

type View = "suppliers" | "bills" | "purchases";

export function Purchases({ branch }: { branch: number }) {
  const { user } = useApp();
  const buyer = user?.role === "admin" || user?.role === "manager";
  const [view, setView] = useState<View>("suppliers"), [chosen, setChosen] = useState<number | null>(null), [billFrom, setBillFrom] = useState<number | null>(null);
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => api<Supplier[]>("/suppliers") });
  const steps: { id: View; name: string; note: string; icon: React.ReactNode }[] = [
    { id: "suppliers", name: "Suppliers", note: "Who you buy from and what", icon: <StorefrontOutlined /> },
    ...(buyer ? [{ id: "bills" as const, name: "Supplier bills", note: "Upload a bill to add stock", icon: <ReceiptLongOutlined /> }] : []),
    { id: "purchases", name: "Purchases", note: "Orders and goods received", icon: <LocalShippingOutlined /> },
  ];
  return (
    <>
      <Heading title="Purchases" subtitle="Add your suppliers and their products, then upload each bill to add the goods to stock." />
      <nav className="buy-steps" aria-label="Purchases">
        {steps.map((s) => (
          <button key={s.id} type="button" aria-current={view === s.id ? "page" : undefined} onClick={() => { setView(s.id); setBillFrom(null); if (s.id === "suppliers") setChosen(null); }}>
            <span className="icon" aria-hidden="true">{s.icon}</span><span><strong>{s.name}</strong><small>{s.note}</small></span>
          </button>
        ))}
      </nav>
      <div className="buy-view" key={view}>
        {view === "suppliers" ? <Suppliers branch={branch} chosen={chosen} setChosen={setChosen} onUpload={(id) => { setBillFrom(id); setView("bills"); }} />
          : view === "bills" ? <SupplierBills branch={branch} supplier={suppliers.data?.find((s) => s.id === billFrom) || null} clearSupplier={() => setBillFrom(null)} />
            : <PurchaseList branch={branch} buyer={buyer} />}
      </div>
    </>
  );
}

function PurchaseList({ branch, buyer }: { branch: number; buyer: boolean }) {
  const { notify } = useApp(), qc = useQueryClient(), confirmation = useConfirmDialog();
  const query = usePagedList<Purchase>({ queryKey: ["purchases", branch], url: branch ? `/purchases?branch_id=${branch}` : "/purchases" });
  const [receive, setReceive] = useState<Purchase | null>(null), [received, setReceived] = useState("1"), [receivedCost, setReceivedCost] = useState("1"), [busy, setBusy] = useState(false);
  async function accept() {
    if (!receive) return;
    setBusy(true);
    try {
      await post(`/purchases/${receive.id}/receive`, { quantity: received, unit_cost: receivedCost }, key());
      setReceive(null);
      await qc.invalidateQueries();
      notify("Goods received. Stock and cost price are updated.");
    } catch (err) { notify((err as Error).message); } finally { setBusy(false); }
  }
  async function cancel(p: Purchase) {
    if (!(await confirmation.ask(`Cancel PO-${p.id}, ${p.name} from ${p.supplier}?`, { title: "Cancel order", confirmLabel: "Cancel order", danger: true }))) return;
    try { await post(`/purchases/${p.id}/cancel`); await qc.invalidateQueries({ queryKey: ["purchases"] }); }
    catch (err) { notify((err as Error).message); }
  }
  return (
    <>
      {query.isError && <Alert severity="error">{query.error.message}</Alert>}
      <DataTable
        rows={query.data || []}
        columns={[
          { label: "Purchase", value: (p) => `PO-${p.id}` },
          { label: "Supplier", value: (p) => p.supplier },
          { label: "Product", value: (p) => p.name },
          { label: "Ordered", value: (p) => quantity(p.quantity) },
          { label: "Received", value: (p) => quantity(p.received) },
          { label: "Buying price", value: (p) => money(p.unit_cost) },
          { label: "Selling price", value: (p) => money(p.selling_price) },
          { label: "Profit / unit", value: (p) => <><strong>{money(p.profit_per_unit)}</strong><Typography variant="caption" display="block">{p.margin_percent}% margin</Typography></> },
          { label: "Status", value: (p) => <Status value={p.status} /> },
          { label: "Action", value: (p) => p.status === "ordered" ? (
            <Stack direction="row">
              <Button onClick={() => { setReceive(p); setReceived(String(Number(p.quantity) - Number(p.received))); setReceivedCost(p.unit_cost); }}>Receive</Button>
              {buyer && Number(p.received) === 0 && <Button color="error" onClick={() => void cancel(p)}>Cancel</Button>}
            </Stack>) : null },
        ]}
      />
      <Dialog open={!!receive} onClose={() => setReceive(null)}>
        <DialogTitle>Receive PO-{receive?.id}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Alert severity="info">Receive accepted sellable goods only. Record damaged goods separately through inventory.</Alert>
            <TextField type="number" label="Accepted quantity" value={received} onChange={(e) => setReceived(e.target.value)} inputProps={{ min: 0.001, step: 0.001 }} />
            <TextField type="number" label="Actual buying price per unit" value={receivedCost} onChange={(e) => setReceivedCost(e.target.value)} inputProps={{ min: 0.01, step: 0.01 }}
              helperText={receive && Number(receive.received) > 0 ? "Fixed after the first partial receipt" : "Confirm the supplier bill price"} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReceive(null)}>Cancel</Button>
          <Button variant="contained" disabled={busy || Number(received) <= 0 || Number(receivedCost) <= 0} onClick={() => void accept()}>Receive goods</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
