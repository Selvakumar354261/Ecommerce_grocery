import { useState } from "react";
import { Alert, MenuItem, Paper, TextField, Typography } from "@mui/material";
import LocalMallOutlined from "@mui/icons-material/LocalMallOutlined";
import PointOfSaleOutlined from "@mui/icons-material/PointOfSaleOutlined";
import { PageControls, usePagedList } from "../../components/pagination";
import { api, date, money } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Order, Sale } from "../../lib/types";
import type { Bill } from "../../lib/salesReport";
import { OnlineReceipt, Receipt } from "../sales/receipts";

const kinds = [["", "All"], ["pos", "In-store"], ["online", "Online"]];
const methods: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", split: "Split", rewards: "Rewards", unknown: "Not recorded" };

/** Every bill of the chosen dates. A tap opens the receipt. */
export function ReportBills({ span, dates, branch }: { span: string; dates: string; branch: number }) {
  const { notify } = useApp();
  const [kind, setKind] = useState(""), [payment, setPayment] = useState(""), [returned, setReturned] = useState(false), [search, setSearch] = useState(""), [sort, setSort] = useState("newest");
  const [sale, setSale] = useState<Sale | null>(null), [order, setOrder] = useState<Order | null>(null);
  const filters = new URLSearchParams({ sort, ...(kind ? { kind } : {}), ...(payment ? { payment } : {}), ...(returned ? { returned: "true" } : {}), ...(search.trim() ? { search: search.trim() } : {}) });
  const list = usePagedList<Bill>({ queryKey: ["sales-report", "records"], url: `/reports/sales/records?${span}&${filters}` });
  async function open(b: Bill) {
    try { if (b.kind === "pos") setSale(await api<Sale>(`/sales/${b.id}`)); else setOrder(await api<Order>(`/orders/${b.id}`)); } catch (e) { notify((e as Error).message); }
  }
  return (
    <Paper variant="outlined" component="section" className="panel">
      <div className="panel-head"><div><Typography variant="h6" component="h2">All bills</Typography><p>{dates} · {list.pager.total.toLocaleString("en-IN")} {list.pager.total === 1 ? "bill" : "bills"}</p></div></div>
      <div className="report-tools">
        <div className="report-chips" role="group" aria-label="Kind of bill">{kinds.map(([id, name]) => <button type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{name}</button>)}<button type="button" aria-pressed={returned} onClick={() => setReturned(!returned)}>With returns</button></div>
        <TextField size="small" className="wide" label="Bill number, customer, mobile or item" value={search} onChange={(e) => setSearch(e.target.value)} />
        <TextField select size="small" label="Paid by" value={payment} onChange={(e) => setPayment(e.target.value)} slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}><MenuItem value="">Any way</MenuItem>{Object.entries(methods).map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}</TextField>
        <TextField select size="small" label="Order" value={sort} onChange={(e) => setSort(e.target.value)}><MenuItem value="newest">Newest first</MenuItem><MenuItem value="oldest">Oldest first</MenuItem><MenuItem value="highest">Highest first</MenuItem><MenuItem value="lowest">Lowest first</MenuItem></TextField>
      </div>
      {list.isError ? <Alert severity="error">{list.error.message}</Alert> : !list.isPending && !list.data.length && <p className="panel-empty">{filters.size > 1 ? "No bill matches." : "No bills in these dates."}</p>}
      <ul className="report-bills">
        {list.data.map((b) => (
          <li key={b.kind + b.id}>
            <button type="button" onClick={() => void open(b)} aria-label={`Open ${b.number}, ${b.customer}, ${money(b.net)}`}>
              <i className={b.kind}>{b.kind === "pos" ? <PointOfSaleOutlined /> : <LocalMallOutlined />}</i>
              <span><strong>{b.number}</strong><small>{date(b.created_at)}</small></span>
              <span><strong>{b.customer}</strong><small>{b.mobile}</small></span>
              <span><strong>{methods[b.payment] || b.payment}</strong><small>{[b.cashier || "Online", !branch && b.branch].filter(Boolean).join(" · ")}</small></span>
              <span className="sum"><strong>{money(b.net)}</strong>{(Number(b.returned) > 0 || Number(b.exchanged) > 0) ? <small>{money(b.returned)} returned{Number(b.exchanged) > 0 && `, ${money(b.exchanged)} given`}</small> : Number(b.discount) > 0 && <small>{money(b.discount)} discount</small>}</span>
            </button>
          </li>
        ))}
      </ul>
      <PageControls pager={list.pager} />
      <Receipt receipt={sale} close={() => setSale(null)} />
      <OnlineReceipt order={order} close={() => setOrder(null)} />
    </Paper>
  );
}
