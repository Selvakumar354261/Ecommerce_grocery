import { useState } from "react";
import { Alert, Paper, Switch } from "@mui/material";
import DeliveryDiningOutlined from "@mui/icons-material/DeliveryDiningOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { useApp } from "../../lib/context";

type Row = { id: number; name: string; accepting_orders: boolean; products: number; delivery_people: number };

/** Which branches customers can order from, and what is still missing there. */
export function OnlineShop({ branch }: { branch: number }) {
  const { user, notify } = useApp(), qc = useQueryClient(), { ask } = useConfirmDialog(), [busy, setBusy] = useState(0);
  const query = useQuery({ queryKey: ["online-branches"], queryFn: () => api<Row[]>("/online/branches"), refetchInterval: 60000 });
  const rows = (query.data || []).filter((b) => !branch || b.id === branch), admin = user?.role === "admin";
  async function change(row: Row, on: boolean) {
    if (!on && !(await ask("Customers can't place new orders at this branch until you switch it on again. Orders already placed go on as usual.", { title: `Stop online orders at ${row.name}?`, confirmLabel: "Stop orders", danger: true }))) return;
    setBusy(row.id);
    try {
      await api(`/online/branches/${row.id}`, { method: "PUT", body: JSON.stringify({ accepting_orders: on }) });
      await Promise.all([qc.invalidateQueries({ queryKey: ["online-branches"] }), qc.invalidateQueries({ queryKey: ["branches"] })]);
      notify(on ? `${row.name} takes online orders now.` : `Online orders stopped at ${row.name}.`);
    } catch (e) { notify((e as Error).message); } finally { setBusy(0); }
  }
  if (query.isError) return <Alert severity="error" sx={{ mb: 2 }}>{query.error.message}</Alert>;
  return (
    <Paper variant="outlined" className="online-shop" component="section" aria-label="Online shop">
      <h2>Your online shop</h2>
      <ul>
        {rows.map((b) => (
          <li key={b.id} className={b.accepting_orders ? "open" : ""}>
            <span className="online-icon"><StorefrontOutlined /></span>
            <div><strong>{b.name}</strong><p className="online-state"><i />{b.accepting_orders ? "Taking orders" : "Stopped"}</p>
              <small className={b.products ? "" : "missing"}><Inventory2Outlined />{b.products ? `${b.products} products in stock` : "No stock, so nothing can be ordered"}</small>
              <small className={b.delivery_people ? "" : "missing"}><DeliveryDiningOutlined />{b.delivery_people ? `${b.delivery_people} delivery ${b.delivery_people === 1 ? "person" : "people"}` : "No delivery person yet"}</small></div>
            {admin && <Switch checked={b.accepting_orders} disabled={busy === b.id} onChange={(e) => void change(b, e.target.checked)} slotProps={{ input: { "aria-label": `Online orders at ${b.name}` } }} />}
          </li>
        ))}
      </ul>
    </Paper>
  );
}
