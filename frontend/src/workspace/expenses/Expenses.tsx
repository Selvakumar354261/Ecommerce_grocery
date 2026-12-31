import { useState } from "react";
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, TextField, Tooltip, Typography } from "@mui/material";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import Add from "@mui/icons-material/Add";
import AttachFile from "@mui/icons-material/AttachFile";
import BoltOutlined from "@mui/icons-material/BoltOutlined";
import BuildOutlined from "@mui/icons-material/BuildOutlined";
import CampaignOutlined from "@mui/icons-material/CampaignOutlined";
import CleaningServicesOutlined from "@mui/icons-material/CleaningServicesOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import CurrencyRupee from "@mui/icons-material/CurrencyRupee";
import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import FreeBreakfastOutlined from "@mui/icons-material/FreeBreakfastOutlined";
import GavelOutlined from "@mui/icons-material/GavelOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import HomeWorkOutlined from "@mui/icons-material/HomeWorkOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import LocalGasStationOutlined from "@mui/icons-material/LocalGasStationOutlined";
import MoveUpOutlined from "@mui/icons-material/MoveUpOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import QrCode2Outlined from "@mui/icons-material/QrCode2Outlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import ReplayOutlined from "@mui/icons-material/ReplayOutlined";
import WifiOutlined from "@mui/icons-material/WifiOutlined";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, date as dateTime, key, money, post } from "../../lib/api";
import { useApp } from "../../lib/context";
import { againOf, blankDraft, byDay, compared, draftOf, methodName, paidBy, problemOf, shareOfSales, type Draft, type Expense, type Method, type Summary } from "../../lib/expenses";
import { PageControls, usePagedList } from "../../components/pagination";
import { periodName, rangeOf, showDay, showRange, type Period } from "../../lib/period";
import { shrink } from "../../lib/photo";
import { indiaDay } from "../../lib/salary";
import type { Dashboard } from "../../lib/types";
import { useBranches } from "../goods";
import { PeriodCalendar } from "../../components/PeriodCalendar";
import { SalesChart } from "../dashboard/SalesChart";
import { Heading } from "../shared";
import "./expenses.css";

const icons: Record<string, React.ReactNode> = {
  Rent: <HomeWorkOutlined />, Electricity: <BoltOutlined />, Wages: <GroupsOutlined />, "Transport & fuel": <LocalGasStationOutlined />, "Loading & unloading": <MoveUpOutlined />, "Packing material": <Inventory2Outlined />,
  Repairs: <BuildOutlined />, "Phone & internet": <WifiOutlined />, "Tea & food": <FreeBreakfastOutlined />, Cleaning: <CleaningServicesOutlined />, "Tax & fees": <GavelOutlined />, Advertising: <CampaignOutlined />,
};
const methodIcons: Record<Method, React.ReactNode> = { cash: <PaymentsOutlined />, upi: <QrCode2Outlined />, card: <CreditCardOutlined />, bank: <AccountBalanceOutlined /> };
const Icon = ({ kind }: { kind: string }) => <span className="expense-icon" aria-hidden="true">{icons[kind] || <CurrencyRupee />}</span>;
const refreshed = ["expenses", "expense-summary", "expense-options", "dashboard", "shifts"];

type Options = { kinds: string[]; paid_to: string[]; tills: { id: number; cashier: string; cash: string }[] };

function ExpenseDialog({ start, item, onClose }: { start: Draft; item: Expense | null; onClose: () => void }) {
  const { notify } = useApp(), qc = useQueryClient(), today = indiaDay(), branches = useBranches();
  const [draft, setDraft] = useState(start), [own, setOwn] = useState(false), [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState(item?.id ?? 0), [saveKey] = useState(key), [busy, setBusy] = useState(false), [error, setError] = useState(""), [tried, setTried] = useState(false);
  const options = useQuery({ queryKey: ["expense-options", draft.branch_id], queryFn: () => api<Options>(`/expenses/options?branch_id=${draft.branch_id}`), enabled: draft.branch_id > 0 });
  const set = (part: Partial<Draft>) => { setDraft((d) => ({ ...d, ...part })); setError(""); };
  const kinds = options.data?.kinds ?? Object.keys(icons), typed = own || (draft.category !== "" && !kinds.includes(draft.category)), fixed = !!item?.till_closed, wrong = problemOf(draft, today);
  const tills = [...(options.data?.tills ?? [])];
  if (item?.shift_id && item.branch_id === draft.branch_id && !tills.some((t) => t.id === item.shift_id)) tills.push({ id: item.shift_id, cashier: item.till || "Closed", cash: "" });
  async function save() {
    setTried(true);
    if (wrong) return;
    setBusy(true); setError("");
    try {
      const body = { ...draft, category: draft.category.trim(), paid_to: draft.paid_to.trim(), note: draft.note.trim(), shift_id: draft.method === "cash" ? draft.shift_id : null };
      const { id } = saved ? await api<Expense>(`/expenses/${saved}`, { method: "PUT", body: JSON.stringify(body) }) : await post<Expense>("/expenses", body, saveKey);
      // From here on a second try changes this expense instead of adding another one.
      setSaved(id);
      if (file) {
        const small = await shrink(file, 2000);
        try { await api(`/expenses/${id}/bill?${new URLSearchParams({ filename: small.name })}`, { method: "PUT", body: small, headers: { "Content-Type": small.type || "application/octet-stream" } }); }
        catch (e) { throw new Error(`The expense is saved, but the bill was not added. ${(e as Error).message}`); }
      }
      notify(`${body.category} ${money(body.amount)} is saved.`); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); void Promise.all(refreshed.map((k) => qc.invalidateQueries({ queryKey: [k] }))); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="sm" slotProps={{ paper: { component: "form", noValidate: true, onSubmit: (e: React.FormEvent) => { e.preventDefault(); void save(); } } as object }}>
      <DialogTitle>{item ? "Change expense" : "Add expense"}</DialogTitle>
      <DialogContent className="expense-form">
        {fixed && <Alert severity="info">This cash came from a till that is already closed, so only the type, name and note can change.</Alert>}
        <TextField className="expense-amount" type="number" label="Amount (₹)" required autoFocus={!item} disabled={fixed} value={draft.amount} onChange={(e) => set({ amount: e.target.value })} slotProps={{ htmlInput: { min: 0, step: "any", inputMode: "decimal" } }} />
        <fieldset className="expense-kinds">
          <legend>What was it for?</legend>
          {kinds.map((k) => <button type="button" key={k} aria-pressed={!typed && draft.category === k} onClick={() => { setOwn(false); set({ category: k }); }}><Icon kind={k} />{k}</button>)}
          <button type="button" aria-pressed={typed} onClick={() => { setOwn(true); if (!typed) set({ category: "" }); }}><span className="expense-icon" aria-hidden="true"><Add /></span>Something else</button>
        </fieldset>
        {typed && <TextField label="Type of expense" required autoFocus={own} value={draft.category} onChange={(e) => set({ category: e.target.value })} slotProps={{ htmlInput: { maxLength: 40 } }} helperText="It will be offered as a choice next time." />}
        <fieldset className="expense-methods">
          <legend>How was it paid?</legend>
          {(Object.keys(methodName) as Method[]).map((m) => <button type="button" key={m} disabled={fixed} aria-pressed={draft.method === m} onClick={() => set({ method: m, shift_id: null })}>{methodIcons[m]}{methodName[m]}</button>)}
        </fieldset>
        {draft.method === "cash" && tills.length > 0 && (
          <TextField select label="Where did the cash come from?" disabled={fixed} value={draft.shift_id ?? 0} onChange={(e) => set({ shift_id: Number(e.target.value) || null })}
            helperText={draft.shift_id ? "That cashier will have this much less to hand over at closing." : "Choose a cashier’s till only if the money was taken out of it."}>
            <MenuItem value={0}>Not from a till</MenuItem>
            {tills.map((t) => <MenuItem key={t.id} value={t.id}>{t.cashier}’s till{t.cash && ` (${money(t.cash)} in it)`}</MenuItem>)}
          </TextField>
        )}
        <div className="expense-pair">
          <TextField type="date" label="Date" required disabled={fixed} value={draft.spent_on} onChange={(e) => set({ spent_on: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
          {branches.data && branches.data.length > 1 && <TextField select label="Branch" required disabled={fixed} value={draft.branch_id || ""} onChange={(e) => set({ branch_id: Number(e.target.value), shift_id: null })}>{branches.data.map((b) => <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>)}</TextField>}
        </div>
        <Autocomplete freeSolo options={options.data?.paid_to ?? []} inputValue={draft.paid_to} onInputChange={(_, paid_to) => set({ paid_to })} renderInput={(p) => <TextField {...p} label="Paid to" slotProps={{ htmlInput: { ...p.inputProps, maxLength: 120 } }} />} />
        <TextField label="Note" value={draft.note} multiline maxRows={4} onChange={(e) => set({ note: e.target.value })} slotProps={{ htmlInput: { maxLength: 500 } }} />
        <div className="expense-bill">
          <Button component="label" variant="outlined" startIcon={<PhotoCameraOutlined />}>{file || item?.bill ? "Change the bill" : "Add the bill"}<input hidden type="file" accept="image/*,application/pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(""); }} /></Button>
          <span>{file ? file.name : item?.bill || "Photo or PDF, if you have one"}</span>
          {file && <IconButton size="small" aria-label="Do not add this file" onClick={() => setFile(null)}><CloseOutlined fontSize="small" /></IconButton>}
        </div>
        {tried && wrong && <Alert severity="warning">{wrong}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{busy ? "Saving…" : "Save expense"}</Button>
      </DialogActions>
    </Dialog>
  );
}

function RemoveDialog({ item, onClose }: { item: Expense; onClose: () => void }) {
  const { notify } = useApp(), qc = useQueryClient(), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function remove() {
    setBusy(true); setError("");
    try {
      await post(`/expenses/${item.id}/remove`, { reason });
      await Promise.all(refreshed.map((k) => qc.invalidateQueries({ queryKey: [k] })));
      notify("The expense is removed."); onClose();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="xs">
      <DialogTitle>Remove {item.category} {money(item.amount)}?</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>It will no longer count in any total. You can still find it under “Removed”.</Typography>
        <TextField fullWidth autoFocus required label="Why?" placeholder="Entered twice" value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 300 } }} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions><Button disabled={busy} onClick={onClose}>Cancel</Button><Button variant="contained" color="error" disabled={busy || reason.trim().length < 3} onClick={() => void remove()}>Remove expense</Button></DialogActions>
    </Dialog>
  );
}

export function Expenses({ branch }: { branch: number }) {
  const today = indiaDay();
  const [period, setPeriod] = useState<Period>({ preset: "month" }), [kind, setKind] = useState(""), [search, setSearch] = useState(""), [removed, setRemoved] = useState(false);
  const [open, setOpen] = useState<{ draft: Draft; item: Expense | null } | null>(null), [removing, setRemoving] = useState<Expense | null>(null);
  const range = rangeOf(period, today), span = new URLSearchParams({ start: range.start, end: range.end, ...(branch ? { branch_id: String(branch) } : {}) }).toString();
  const summary = useQuery({ queryKey: ["expense-summary", span], queryFn: () => api<Summary>(`/expenses/summary?${span}`), placeholderData: keepPreviousData });
  const sales = useQuery({ queryKey: ["dashboard", branch, `${range.start}/${range.end}`], queryFn: () => api<Dashboard>(`/dashboard?${span}`), placeholderData: keepPreviousData });
  const list = usePagedList<Expense>({ queryKey: ["expenses"], url: `/expenses?${span}&${new URLSearchParams({ ...(kind ? { category: kind } : {}), ...(search.trim() ? { search: search.trim() } : {}), ...(removed ? { removed: "true" } : {}) })}` });
  const s = summary.data, spent = Number(s?.total ?? 0), sold = Number(sales.data?.period_sales ?? 0), change = s && compared(spent, Number(s.previous)), share = shareOfSales(spent, sold);
  const start = () => setOpen({ draft: blankDraft(branch, today), item: null });
  const most = Math.max(1, ...(s?.kinds.map((k) => Number(k.total)) ?? [])), nothing = !!s && !s.count && !removed && !summary.isPlaceholderData;
  return (
    <>
      <Heading title="Expenses" subtitle="What it costs to run the shop. Goods you buy to sell belong in Purchases." action={
        <div className="dashboard-filters">
          <PeriodCalendar value={period} today={today} onChange={setPeriod} />
          {!!s?.count && <Button variant="outlined" href={`/api/v1/expenses/export?${span}`} startIcon={<DownloadOutlined />}>Download Excel</Button>}
          <Button variant="contained" startIcon={<Add />} onClick={start}>Add expense</Button>
        </div>
      } />
      {summary.isError && <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => void summary.refetch()}>Retry</Button>}>{summary.error.message}</Alert>}
      {s && <div className="expenses" aria-busy={summary.isPlaceholderData}>
        <section className="expense-hero" aria-label="Total">
          <div>
            <h2>Spent, {periodName(period, today).toLowerCase()}</h2>
            <strong key={s.total}>{money(s.total)}</strong>
            <p>{showRange(range)} · {s.count} {s.count === 1 ? "expense" : "expenses"}</p>
            {change && <p className={change.more ? "more" : "less"}>{change.text} ({money(s.previous)})</p>}
          </div>
          {sales.data && <dl>
            <div><dt>Sales</dt><dd>{money(sold)}</dd></div>
            <div><dt>Expenses</dt><dd>−{money(spent)}</dd></div>
            <div className="sum"><dt>Left, before the cost of goods</dt><dd>{money(sold - spent)}</dd></div>
            {share && <div className="share"><i style={{ width: `${Math.min(100, (spent / sold) * 100)}%` }} /><span>{share}</span></div>}
          </dl>}
          <div className="expense-coins" aria-hidden="true"><i>₹</i><i>₹</i><i>₹</i></div>
        </section>
        {nothing ? (
          <section className="expense-empty">
            <h2>Nothing entered for these dates</h2><p>Tap what you paid for to add it.</p>
            <div className="expense-kinds">{Object.keys(icons).map((k) => <button type="button" key={k} onClick={() => setOpen({ draft: { ...blankDraft(branch, today), category: k }, item: null })}><Icon kind={k} />{k}</button>)}</div>
          </section>
        ) : !!s.count && <div className="expense-panels">
          <div>
            <SalesChart one trend={s.trend.map((t) => ({ day: t.day, pos: t.total, online: "0" }))} />
            {s.branches.length > 1 && <Paper variant="outlined" className="panel wide"><div className="panel-head"><div><Typography variant="h6" component="h2">By branch</Typography></div></div><ul className="expense-paid">{s.branches.map((b) => <li key={b.id}><span>{b.name}</span><b>{money(b.total)}</b></li>)}</ul></Paper>}
          </div>
          <Paper variant="outlined" className="panel">
            <div className="panel-head"><div><Typography variant="h6" component="h2">Where it went</Typography><p>Tap a type to see only those</p></div>{kind && <Button size="small" onClick={() => setKind("")}>Show all</Button>}</div>
            <div className="expense-shares">
              {s.kinds.map((k) => (
                <button type="button" key={k.name} aria-pressed={kind === k.name} onClick={() => setKind(kind === k.name ? "" : k.name)}>
                  <Icon kind={k.name} /><span>{k.name}<small>{k.count} {k.count === 1 ? "time" : "times"} · {Math.round((Number(k.total) / spent) * 100)}%</small></span><b>{money(k.total)}</b><i style={{ width: `${(Number(k.total) / most) * 100}%` }} />
                </button>
              ))}
            </div>
            <ul className="expense-paid">{s.methods.map((m) => <li key={m.name}>{methodIcons[m.name]}<span>{methodName[m.name]}</span><b>{money(m.total)}</b></li>)}</ul>
          </Paper>
        </div>}
        {!nothing && <Paper variant="outlined" component="section" className="panel expense-list">
          <div className="expense-find">
            <h2>{removed ? "Removed" : kind || "All expenses"}</h2>
            <TextField size="small" label="Search type, name or note" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Button size="small" aria-pressed={removed} onClick={() => setRemoved(!removed)}>{removed ? "Back to expenses" : "Removed"}</Button>
          </div>
          {!list.isPending && !list.data.length && <p className="panel-empty">{removed ? "Nothing was removed in these dates." : "Nothing matches."}</p>}
          {byDay(list.data).map((d) => (
            <section key={d.day}>
              <h3><span>{showDay(d.day, { weekday: "long", day: "numeric", month: "short", year: "numeric" })}</span>{d.items.length > 1 && !removed && <span>{money(d.total)}</span>}</h3>
              <ul>
                {d.items.map((e) => (
                  <li key={e.id} className={e.removed_at ? "gone" : ""}>
                    <Icon kind={e.category} />
                    <div className="expense-what">
                      <strong>{e.category}{e.paid_to && <> · {e.paid_to}</>}</strong>
                      {e.note && <p>{e.note}</p>}
                      <small>{paidBy(e)}{!branch && ` · ${e.branch_name}`}{e.added_by && ` · added by ${e.added_by}`}</small>
                      {e.removed_at && <small className="why">Removed by {e.removed_by} on {dateTime(e.removed_at)}: {e.remove_reason}</small>}
                    </div>
                    <b>{money(e.amount)}</b>
                    <div className="expense-acts">
                      {e.bill && <Button size="small" startIcon={<AttachFile />} href={`/api/v1/expenses/${e.id}/bill`} target="_blank" rel="noreferrer">Bill</Button>}
                      {!e.removed_at && <>
                        <Tooltip title="Add again"><IconButton size="small" aria-label={`Add ${e.category} again`} onClick={() => setOpen({ draft: againOf(e, today), item: null })}><ReplayOutlined fontSize="small" /></IconButton></Tooltip>
                        <Tooltip title="Change"><IconButton size="small" aria-label={`Change ${e.category} ${money(e.amount)}`} onClick={() => setOpen({ draft: draftOf(e), item: e })}><EditOutlined fontSize="small" /></IconButton></Tooltip>
                        <Tooltip title={e.till_closed ? "Its till is closed, so it stays" : "Remove"}><span><IconButton size="small" disabled={e.till_closed} aria-label={`Remove ${e.category} ${money(e.amount)}`} onClick={() => setRemoving(e)}><DeleteOutlined fontSize="small" /></IconButton></span></Tooltip>
                      </>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <PageControls pager={list.pager} />
        </Paper>}
        {nothing && <Button className="expense-removed" startIcon={<ReceiptLongOutlined />} onClick={() => setRemoved(true)}>See removed expenses</Button>}
      </div>}
      {open && <ExpenseDialog start={open.draft} item={open.item} onClose={() => setOpen(null)} />}
      {removing && <RemoveDialog item={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
