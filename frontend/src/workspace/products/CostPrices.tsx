import { useState } from "react";
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, Stack, Typography } from "@mui/material";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import TrendingDown from "@mui/icons-material/TrendingDown";
import UploadFileOutlined from "@mui/icons-material/UploadFileOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, key, money, post, upload } from "../../lib/api";
import { useApp } from "../../lib/context";
import { PageControls, useLocalPage } from "../../components/pagination";
import { profits } from "../../lib/profit";
import type { Prices } from "../../lib/profit";
import "./cost-prices.css";

/** What one unit costs and what is left after selling it. */
export function ProfitLine(prices: Prices) {
  const found = profits(prices);
  if (!found) return <p className="profit-line none">Cost price: not set</p>;
  return (
    <div className="profit-line">
      <span>Cost: {money(prices.cost_price!)}</span>
      {found.rows.map((r) =>
        r.amount < 0
          ? <span key={r.name} className="profit loss"><TrendingDown fontSize="inherit" />{r.name} loses {money(-r.amount)}</span>
          : <span key={r.name} className="profit">{r.name} profit {money(r.amount)} ({r.percent}%)</span>)}
      {!!found.losing.length && <span className="profit loss"><TrendingDown fontSize="inherit" />Quantity price {found.losing.map(money).join(", ")} is below cost</span>}
    </div>
  );
}

type Entry = { variant_id: number; sku: string; name: string; unit: string; expected: string | null; cost_price: string; price: string; below_cost: boolean };

export function CostPrices() {
  const { notify } = useApp(), qc = useQueryClient();
  const [open, setOpen] = useState(false), [missing, setMissing] = useState(true), [items, setItems] = useState<Entry[]>([]), [same, setSame] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saveKey, setSaveKey] = useState("");
  const count = useQuery({ queryKey: ["cost-prices"], queryFn: () => api<{ total: number; known: number }>("/admin/cost-prices"), enabled: open });
  const page = useLocalPage(items);
  const losing = items.filter((x) => x.below_cost).length;
  async function read(file: File) {
    setBusy(true); setError(""); setItems([]); setSame(0);
    try {
      const result = await upload<{ items: Entry[]; same: number }>("/admin/cost-prices/preview", file);
      // The ones that lose money come first, so they are seen before saving.
      setItems([...result.items].sort((a, b) => Number(b.below_cost) - Number(a.below_cost)));
      setSame(result.same); setSaveKey(key());
      if (!result.items.length) setError("Every cost price in this file is already saved.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setError("");
    try {
      const { changed } = await post<{ changed: number }>("/admin/cost-prices/import", { items: items.map(({ variant_id, expected, cost_price }) => ({ variant_id, expected, cost_price })) }, saveKey);
      await qc.invalidateQueries();
      setOpen(false); notify(`${changed} cost ${changed === 1 ? "price" : "prices"} saved.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const { total = 0, known = 0 } = count.data || {};
  return (
    <>
      <Button variant="outlined" startIcon={<PaymentsOutlined />} onClick={() => { setItems([]); setSame(0); setError(""); setOpen(true); }}>Cost prices</Button>
      <Dialog open={open} onClose={() => { if (!busy) setOpen(false); }} fullWidth maxWidth="md">
        <DialogTitle>Cost prices</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5}>
            <Box className="cost-count">
              {count.isError ? <Alert severity="error" action={<Button onClick={() => void count.refetch()}>Retry</Button>}>Could not count the cost prices.</Alert> : <>
                <p><strong>{count.data ? known : "–"}</strong> of {count.data ? total : "–"} selling options have a cost price</p>
                <LinearProgress variant="determinate" value={total ? (known / total) * 100 : 0} aria-label="Selling options with a cost price" />
              </>}
            </Box>
            {!items.length && <ol className="cost-steps">
              <li><div><strong>Download your products</strong><p>The file already lists each product with its selling prices.</p>
                <FormControlLabel control={<Checkbox checked={missing} onChange={(e) => setMissing(e.target.checked)} />} label="Only products without a cost price" />
                <Button variant="outlined" startIcon={<DownloadOutlined />} href={`/api/v1/admin/cost-prices/template?missing=${missing}`} disabled={missing && !!count.data && known === total}>Download Excel</Button></div></li>
              <li><div><strong>Fill in new_cost_price</strong><p>Type what you pay for one unit. Leave a cell empty to skip that product, and leave the other columns as they are.</p></div></li>
              <li><div><strong>Upload and check</strong><p>You see every change before anything is saved.</p>
                <Button component="label" variant="contained" startIcon={<UploadFileOutlined />} disabled={busy}>{busy ? "Reading…" : "Upload Excel"}<input hidden type="file" accept=".xlsx" onChange={(e) => { const file = e.target.files?.[0]; if (file) void read(file); e.target.value = ""; }} /></Button></div></li>
            </ol>}
            {error && <Alert severity="error">{error}</Alert>}
            {!!items.length && <>
              <Typography>{items.length} cost {items.length === 1 ? "price" : "prices"} to save.{same ? ` ${same} more ${same === 1 ? "is" : "are"} already the same.` : ""}</Typography>
              {!!losing && <Alert severity="warning">{losing} {losing === 1 ? "product has" : "products have"} a selling price below this cost. Check {losing === 1 ? "it first; it is" : "them first; they are"} at the top.</Alert>}
              <ul className="cost-rows">
                {page.rows.map((x) => <li key={x.variant_id} className={x.below_cost ? "loss" : undefined}>
                  <div><strong>{x.name}</strong><small>{x.sku} · sells at {money(x.price)}/{x.unit}</small></div>
                  <div className="cost-new">{x.expected && <s>{money(x.expected)}</s>}<b>{money(x.cost_price)}</b>{x.below_cost && <small><TrendingDown fontSize="inherit" />Sells below cost</small>}</div>
                </li>)}
              </ul>
              <PageControls pager={page.pager} />
            </>}
          </Stack>
        </DialogContent>
        <DialogActions>
          {!!items.length && <Button disabled={busy} onClick={() => { setItems([]); setError(""); }}>Choose another file</Button>}
          <Button disabled={busy} onClick={() => setOpen(false)}>{items.length ? "Cancel" : "Close"}</Button>
          {!!items.length && <Button variant="contained" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save cost prices"}</Button>}
        </DialogActions>
      </Dialog>
    </>
  );
}
