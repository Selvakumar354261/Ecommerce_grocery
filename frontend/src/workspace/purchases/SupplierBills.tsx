import { useEffect, useRef, useState } from "react";
import { Alert, Autocomplete, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, LinearProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import OpenInNew from "@mui/icons-material/OpenInNew";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, date as dateTime, key, money, post, upload } from "../../lib/api";
import { billProblem, billTotal, comparePrice, costFor } from "../../lib/bill";
import type { BillDraft, Bought, Verdict } from "../../lib/bill";
import { useApp } from "../../lib/context";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { usePagedList } from "../../components/pagination";
import { DataTable } from "../shared";
import { NewProductDialog } from "../products/NewProductDialog";
import { BillCompare, PriceCheck } from "./PriceCheck";
import { SupplierDialog } from "./SupplierDialog";
import type { Supplier } from "./SupplierDialog";
import { shrink } from "../../lib/photo";
import { day, goodsFilter, goodsName, useBranches, useGoods } from "../goods";
import type { Goods } from "../goods";

type Bill = { id: number; branch_name: string; supplier_id: number | null; supplier: string; supplier_text: string; supplier_gstin: string; invoice_number: string; invoice_date: string | null; total: string | null; status: "draft" | "confirmed" | "cancelled" | "removed"; warnings: string[]; created_at: string; line_count?: number };
type Line = { id: number; description: string; pack: string; unit: string; quantity: string; free: string; weight: string | null; amount: string; net: string; warnings: string[]; suggestions: number[]; match: string; variant_id: number | null; stock_quantity: string | null; unit_cost: string | null; product?: string | null };
type Detail = Bill & { file_name: string; file_kind: "pdf" | "image" | "file"; lines: Line[]; bought: Record<number, Bought>; waiting: { id: number; name: string; quantity: string; unit: string }[]; history: { event: "uploaded" | "confirmed" | "undone" | "removed"; at: string; by: string }[] };
const statusName = { draft: "Check it", confirmed: "In stock", cancelled: "Undone", removed: "Removed" };
const eventName = { uploaded: "Uploaded", confirmed: "Added to stock", undone: "Undone", removed: "Removed" };

export function SupplierBills({ branch, supplier, clearSupplier }: { branch: number; supplier: Supplier | null; clearSupplier: () => void }) {
  const { user } = useApp(), qc = useQueryClient();
  const branches = useBranches(!branch && !user?.branch_id);
  const [place, setPlace] = useState(0), [open, setOpen] = useState<number | null>(null), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const at = branch || user?.branch_id || place;
  const bills = usePagedList<Bill>({ queryKey: ["purchase-invoices", branch], url: branch ? `/purchase-invoices?branch_id=${branch}` : "/purchase-invoices" });
  async function send(file: File) {
    if (!at) { setError("Choose the branch that received the goods first."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const small = await shrink(file);
      if (small.size > 5_000_000) throw new Error("The bill must be 5 MB or smaller.");
      const result = await upload<{ ids: number[] }>(`/purchase-invoices/upload?${new URLSearchParams({ branch_id: String(at), filename: small.name, ...(supplier ? { supplier_id: String(supplier.id) } : {}) })}`, small);
      await qc.invalidateQueries({ queryKey: ["purchase-invoices"] });
      if (result.ids.length === 1) setOpen(result.ids[0]); else setMessage(`${result.ids.length} bills were found in this file. Check each one below.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <div className={`bill-drop${over ? " over" : ""}${busy ? " reading" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const file = e.dataTransfer.files[0]; if (file && !busy) void send(file); }}>
        <div className="bill-art" aria-hidden="true"><i /><i /><i /><i /><b /></div>
        <div className="bill-ask">
          <h2>{busy ? "Reading the bill…" : supplier ? `Upload a bill from ${supplier.name}` : "Upload a supplier bill"}</h2>
          <p role="status">{busy ? "This takes a few seconds." : "Take a photo or choose a PDF, Excel or CSV file. The products, quantities and prices are filled in for you to check."}</p>
          {!branch && !user?.branch_id && <TextField select size="small" label="Goods received at" value={place || ""} onChange={(e) => { setPlace(Number(e.target.value)); setError(""); }} sx={{ minWidth: 240, mb: 2 }}>{(branches.data || []).map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}</TextField>}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button component="label" variant="contained" size="large" startIcon={<PhotoCameraOutlined />} disabled={busy || !at}>Choose photo or file<input hidden type="file" accept="image/*,.pdf,.xlsx,.csv" onChange={(e) => { const file = e.target.files?.[0]; if (file) void send(file); e.target.value = ""; }} /></Button>
            {supplier && !busy && <Button onClick={clearSupplier}>Bill is from another supplier</Button>}
          </Stack>
        </div>
      </div>
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mt: 2 }}>{message}</Alert>}
      <Typography variant="h6" component="h3" sx={{ mt: 4, mb: 1.5 }}>Your bills</Typography>
      {bills.isError && <Alert severity="error">{bills.error.message}</Alert>}
      <DataTable rows={bills.data || []} columns={[
        { label: "Supplier", value: (x) => <strong>{x.supplier || "Not found"}</strong> },
        { label: "Bill no.", value: (x) => x.invoice_number || "None" },
        { label: "Date", value: (x) => day(x.invoice_date) || "Not found" },
        { label: "Branch", value: (x) => x.branch_name },
        { label: "Items", value: (x) => x.line_count },
        { label: "Total", value: (x) => (x.total ? money(x.total) : "Not found") },
        { label: "Status", value: (x) => <Chip size="small" label={statusName[x.status]} color={x.status === "draft" ? "warning" : x.status === "confirmed" ? "success" : "default"} /> },
        { label: "Action", value: (x) => <Button size="small" variant={x.status === "draft" ? "contained" : "text"} onClick={() => setOpen(x.id)}>{x.status === "draft" ? "Check" : "View"}</Button> },
      ]} />
      {open !== null && <BillDialog key={open} id={open} close={() => setOpen(null)} />}
    </>
  );
}

function BillDialog({ id, close }: { id: number; close: () => void }) {
  const [busy, setBusy] = useState(false);
  // Loaded once, so a refresh in the background cannot replace what is being typed.
  const detail = useQuery({ queryKey: ["purchase-invoice", id], queryFn: () => api<Detail>(`/purchase-invoices/${id}`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false });
  const goods = useGoods(), suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => api<Supplier[]>("/suppliers") });
  const failed = [detail, goods, suppliers].find((q) => q.isError);
  const ready = detail.data && goods.data && suppliers.data;
  return (
    <Dialog open onClose={() => { if (!busy) close(); }} fullWidth maxWidth="xl" slotProps={{ paper: { className: "bill-dialog" } }}>
      {!ready ? <><DialogTitle>Supplier bill</DialogTitle><DialogContent>{failed ? <Alert severity="error" action={<Button onClick={() => void failed.refetch()}>Retry</Button>}>{failed.error?.message}</Alert> : <LinearProgress />}</DialogContent><DialogActions><Button onClick={close}>Close</Button></DialogActions></>
        : detail.data.status === "draft" ? <Check bill={detail.data} goods={goods.data} suppliers={suppliers.data} busy={busy} setBusy={setBusy} close={close} />
          : <Done bill={detail.data} busy={busy} setBusy={setBusy} close={close} />}
    </Dialog>
  );
}

function Original({ bill }: { bill: Detail }) {
  const url = `/api/v1/purchase-invoices/${bill.id}/file`;
  return (
    <aside className="bill-original">
      {bill.file_kind === "image" ? <a href={url} target="_blank" rel="noopener noreferrer" title="Open the photo in full size"><img src={url} alt={`Bill ${bill.invoice_number}`} /></a>
        : bill.file_kind === "pdf" ? <iframe src={`${url}#toolbar=0&view=FitH`} title={`Bill ${bill.invoice_number}`} /> : null}
      <Button size="small" startIcon={<OpenInNew />} href={url} target="_blank" rel="noopener noreferrer">{bill.file_kind === "file" ? `Download ${bill.file_name}` : "Open the original"}</Button>
    </aside>
  );
}

const start = (line: Line): BillDraft => ({ variant_id: line.variant_id, skip: false, quantity: line.stock_quantity || "", cost: line.unit_cost || "", touched: false });

function Check({ bill, goods, suppliers, busy, setBusy, close }: { bill: Detail; goods: Goods[]; suppliers: Supplier[]; busy: boolean; setBusy: (x: boolean) => void; close: () => void }) {
  const { user, notify } = useApp(), qc = useQueryClient(), confirmation = useConfirmDialog();
  const [supplier, setSupplier] = useState(bill.supplier_id), [number, setNumber] = useState(bill.invoice_number), [billDate, setBillDate] = useState(bill.invoice_date || "");
  const [drafts, setDrafts] = useState<Record<number, BillDraft>>(() => Object.fromEntries(bill.lines.map((l) => [l.id, start(l)])));
  const [bought, setBought] = useState(bill.bought), [only, setOnly] = useState<{ verdict: Verdict; ids: number[] } | null>(null);
  const [waiting, setWaiting] = useState(bill.waiting), [adding, setAdding] = useState(false), [creating, setCreating] = useState<Line | null>(null), [error, setError] = useState("");
  const [saveKey, setSaveKey] = useState(key), latest = useRef(0), top = useRef<HTMLDivElement>(null);
  const byId = new Map(goods.map((g) => [g.variant_id, g]));
  const change = (id: number, next: Partial<BillDraft>) => setDrafts((x) => ({ ...x, [id]: { ...x[id], ...next, touched: true } }));
  useEffect(() => { if (error) top.current?.scrollIntoView({ block: "center" }); }, [error]);

  async function chooseSupplier(id: number | null) {
    setSupplier(id); setError("");
    if (!id) return;
    // Another supplier may print other names, so items nobody changed yet are matched again.
    const turn = ++latest.current;
    try {
      const again = await api<Detail>(`/purchase-invoices/${bill.id}?supplier_id=${id}`);
      if (turn !== latest.current) return;
      setWaiting(again.waiting); setBought((x) => ({ ...x, ...again.bought }));
      setDrafts((x) => Object.fromEntries(again.lines.map((l) => [l.id, x[l.id].touched ? x[l.id] : start(l)])));
    } catch (e) { setError((e as Error).message); }
  }
  async function chooseGoods(line: Line, id: number | null) {
    change(line.id, { variant_id: id, skip: false });
    if (!id) return;
    try {
      const filled = await api<{ stock_quantity: string | null; unit_cost: string | null; bought: Bought | null }>(`/purchase-invoices/${bill.id}/lines/${line.id}/fill?variant_id=${id}`);
      if (filled.bought) setBought((x) => ({ ...x, [id]: filled.bought! }));
      setDrafts((x) => (x[line.id].variant_id === id ? { ...x, [line.id]: { ...x[line.id], quantity: filled.stock_quantity || "", cost: filled.unit_cost || "" } } : x));
    } catch (e) { setError((e as Error).message); }
  }
  const all = bill.lines.map((l) => drafts[l.id]), problems = all.filter((d) => billProblem(d)).length, kept = all.filter((d) => !d.skip).length;
  const total = billTotal(all), missing = !supplier ? "Choose the supplier" : !kept ? "Keep at least one item" : problems ? `${problems} ${problems === 1 ? "item needs" : "items need"} attention` : "";
  const check = (d: BillDraft) => (d.skip || !d.variant_id ? null : comparePrice(bought[d.variant_id], d.cost, d.quantity)), results = all.map(check).filter((x) => x !== null);
  // The items are fixed when a box is tapped, so none disappears while its price is being typed.
  const pickOnly = (verdict: Verdict | null) => setOnly(verdict && { verdict, ids: bill.lines.filter((l) => check(drafts[l.id])?.verdict === verdict).map((l) => l.id) });
  async function save() {
    setBusy(true); setError("");
    try {
      const body = { supplier_id: supplier, invoice_number: number.trim(), invoice_date: billDate || null, lines: bill.lines.map((l) => { const d = drafts[l.id]; return d.skip ? { id: l.id, variant_id: null } : { id: l.id, variant_id: d.variant_id, quantity: d.quantity, unit_cost: d.cost }; }) };
      const result = await post<{ items: number }>(`/purchase-invoices/${bill.id}/confirm`, body, saveKey);
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "purchase-invoice" });
      notify(`${result.items} ${result.items === 1 ? "product" : "products"} added to stock at ${bill.branch_name}.`); close();
    } catch (e) { setError((e as Error).message); setSaveKey(key()); } finally { setBusy(false); }
  }
  async function remove() {
    if (!(await confirmation.ask("Remove this bill from the list? Nothing was added to stock.", { title: "Remove bill", confirmLabel: "Remove", danger: true }))) return;
    setBusy(true);
    try { await api(`/purchase-invoices/${bill.id}`, { method: "DELETE" }); await qc.invalidateQueries({ queryKey: ["purchase-invoices"] }); close(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <DialogTitle>Check the bill, then add it to stock</DialogTitle>
      <DialogContent>
        <div className={`bill-check${bill.file_kind === "file" ? " alone" : ""}`}>
          <Original bill={bill} />
          <div className="bill-form">
            <div ref={top}>{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}</div>
            {bill.warnings.map((w) => <Alert key={w} severity="warning" sx={{ mb: 1 }}>{w}</Alert>)}
            {!!waiting.length && <Alert severity="info" sx={{ mb: 1 }}>You already ordered from this supplier: {waiting.map((w) => `PO-${w.id} ${w.name}, ${w.quantity} ${w.unit}`).join("; ")}. If this bill is for that order, add the bill and cancel the order, so the goods are not counted twice.</Alert>}
            <div className="bill-top">
              <Autocomplete options={suppliers} value={suppliers.find((s) => s.id === supplier) || null} onChange={(_, s) => void chooseSupplier(s?.id || null)} getOptionLabel={(s) => s.name} getOptionKey={(s) => s.id} isOptionEqualToValue={(a, b) => a.id === b.id}
                renderInput={(params) => <TextField {...params} required label="Supplier" error={!supplier} helperText={!supplier && bill.supplier_text ? `The bill says: ${bill.supplier_text}` : undefined} />} />
              <TextField label="Bill number" value={number} onChange={(e) => setNumber(e.target.value)} inputProps={{ maxLength: 60 }} />
              <TextField label="Bill date" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            </div>
            {!supplier && user?.role === "admin" && <Button startIcon={<Add />} onClick={() => setAdding(true)} sx={{ mb: 1 }}>Add {bill.supplier_text ? `“${bill.supplier_text}”` : "a new supplier"} to your suppliers</Button>}
            <BillCompare results={results} picked={only?.verdict ?? null} pick={pickOnly} />
            {only && <p className="bill-only" role="status">Only some items are listed. <Button size="small" onClick={() => setOnly(null)}>Show all items</Button></p>}
            <ol className="bill-lines">
              {bill.lines.filter((l) => !only || only.ids.includes(l.id)).map((line) => {
                const d = drafts[line.id], g = d.variant_id ? byId.get(d.variant_id) : undefined, problem = billProblem(d);
                return (
                  <li key={line.id} className={d.skip ? "skipped" : problem ? "todo" : "ready"}>
                    <div className="printed">
                      {d.skip ? null : problem ? <ErrorOutline className="mark" titleAccess="Needs attention" /> : <CheckCircle className="mark" titleAccess="Ready" />}
                      <div><small>On the bill</small><strong>{line.description}{line.pack && ` ${line.pack}`}</strong>
                        <span>{line.quantity} {line.unit}{Number(line.free) > 0 && ` + ${line.free} free`}{line.weight && ` · ${line.weight} kg`} · {money(line.amount)}</span></div>
                      <Button size="small" onClick={() => change(line.id, { skip: !d.skip })}>{d.skip ? "Put back" : "Leave out"}</Button>
                    </div>
                    {!d.skip && <>
                      {line.warnings.map((w) => <p key={w} className="hint warn">{w}</p>)}
                      <div className="fields">
                        <Autocomplete size="small" options={goods} value={g || null} onChange={(_, x) => void chooseGoods(line, x?.variant_id || null)} getOptionLabel={goodsName} getOptionKey={(x) => x.variant_id} isOptionEqualToValue={(a, b) => a.variant_id === b.variant_id} filterOptions={goodsFilter}
                          renderInput={(params) => <TextField {...params} label="Your product" />} />
                        <TextField size="small" type="number" label="Came in" value={d.quantity} onChange={(e) => change(line.id, { quantity: e.target.value, cost: costFor(line.net, e.target.value) || d.cost })} inputProps={{ min: 0, step: "any" }} slotProps={{ input: { endAdornment: g && <InputAdornment position="end">{g.unit}</InputAdornment> } }} />
                        <TextField size="small" type="number" label={g ? `Price per ${g.unit}` : "Buying price"} value={d.cost} onChange={(e) => change(line.id, { cost: e.target.value })} inputProps={{ min: 0, step: 0.01 }} />
                      </div>
                      {!g && <div className="picks">
                        {line.suggestions.map((id) => byId.get(id)).filter((x): x is Goods => !!x).map((x) => <Chip key={x.variant_id} label={goodsName(x)} onClick={() => void chooseGoods(line, x.variant_id)} variant="outlined" color="primary" />)}
                        {user?.role === "admin" && <Button size="small" startIcon={<Add />} onClick={() => setCreating(line)}>New product</Button>}
                      </div>}
                      {g && problem && <p className="hint warn">{problem}</p>}
                      {g && Number(g.price) < Number(d.cost) && <p className="hint"><span className="up">You sell it for {money(g.price)}, which is below this buying price.</span></p>}
                      {g && <PriceCheck key={g.variant_id} past={bought[g.variant_id]} cost={d.cost} quantity={d.quantity} unit={g.unit} supplier={supplier} billDate={billDate} />}
                    </>}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </DialogContent>
      <DialogActions className="bill-actions">
        <div className="bill-sum"><span>Goods {money(total)}</span>{bill.total && <small>Bill total {money(bill.total)}</small>}</div>
        {missing && <span className="bill-missing" role="status">{missing}</span>}
        <Button color="error" disabled={busy} onClick={() => void remove()}>Remove</Button>
        <Button disabled={busy} onClick={close}>Later</Button>
        <Button variant="contained" size="large" disabled={busy || !!missing} onClick={() => void save()}>{busy ? "Adding…" : "Add to stock"}</Button>
      </DialogActions>
      {adding && <SupplierDialog start={{ name: bill.supplier_text, gstin: bill.supplier_gstin }} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); void chooseSupplier(id); }} />}
      {creating && <NewProductDialog start={{ name: `${creating.description} ${creating.pack}`.trim(), unit: creating.unit.replace(/s$/, "") || undefined, cost: costFor(creating.net, creating.quantity) }} onClose={() => setCreating(null)} onSaved={(g) => { void chooseGoods(creating, g.variant_id); setCreating(null); }} />}
    </>
  );
}

function Done({ bill, busy, setBusy, close }: { bill: Detail; busy: boolean; setBusy: (x: boolean) => void; close: () => void }) {
  const { notify } = useApp(), qc = useQueryClient(), confirmation = useConfirmDialog();
  const [error, setError] = useState(""), [undoKey] = useState(key);
  async function undo() {
    if (!(await confirmation.ask("Take these goods out of stock again and put the cost prices back? Do this only if the bill was added by mistake.", { title: "Undo this bill", confirmLabel: "Undo bill", danger: true }))) return;
    setBusy(true); setError("");
    try { await post(`/purchase-invoices/${bill.id}/undo`, {}, undoKey); await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "purchase-invoice" }); notify("The bill was undone."); close(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <DialogTitle>{bill.supplier}{bill.invoice_number && ` · ${bill.invoice_number}`}</DialogTitle>
      <DialogContent>
        <div className={`bill-check${bill.file_kind === "file" ? " alone" : ""}`}>
          <Original bill={bill} />
          <div className="bill-form">
            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            <Alert severity={bill.status === "confirmed" ? "success" : "info"} sx={{ mb: 2 }}>{bill.history.map((h) => `${eventName[h.event]} ${dateTime(h.at)}${h.by && ` by ${h.by}`}`).join(". ")}.</Alert>
            <ul className="supplier-goods">
              {bill.lines.map((l) => <li key={l.id}><div><strong>{l.product || l.description}</strong>{l.product && l.product !== l.description && <small>On the bill: {l.description}</small>}</div>
                <div className="paid">{l.stock_quantity ? <><b>{l.stock_quantity} × {money(l.unit_cost!)}</b><small>{money(Number(l.stock_quantity) * Number(l.unit_cost))}</small><Than past={l.variant_id ? bill.bought[l.variant_id] : undefined} cost={l.unit_cost!} /></> : <small>Left out</small>}</div></li>)}
            </ul>
          </div>
        </div>
      </DialogContent>
      <DialogActions>{bill.status === "confirmed" && <Button color="error" disabled={busy} onClick={() => void undo()}>Undo this bill</Button>}<Button variant="contained" disabled={busy} onClick={close}>Close</Button></DialogActions>
    </>
  );
}

/** How a saved price compares with the purchase before it. */
function Than({ past, cost }: { past?: Bought; cost: string }) {
  const result = comparePrice(past, cost, "1");
  if (!result || result.verdict === "first") return <small>First purchase</small>;
  return result.verdict === "same" ? <small>Same price as before</small> : <small className={result.change > 0 ? "up" : "down"}>{money(Math.abs(result.change))} {result.change > 0 ? "more" : "less"} than before ({result.percent}%)</small>;
}
