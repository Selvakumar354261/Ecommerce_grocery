import { useState } from "react";
import { Paper, TextField, Typography } from "@mui/material";
import { PageControls, useLocalPage } from "../../components/pagination";
import { money, quantity } from "../../lib/api";
import { ranked, type Order, type Report, type Row } from "../../lib/salesReport";
import { Change } from "./Change";

type Tab = "products" | "groups" | "branches" | "cashiers" | "payments";
const tabs: { id: Tab; name: string; note: string }[] = [
  { id: "products", name: "Products", note: "After returns and discounts, without delivery charges" },
  { id: "groups", name: "Groups", note: "After returns and discounts, without delivery charges" },
  { id: "branches", name: "Branches", note: "In-store and online together" },
  { id: "cashiers", name: "Cashiers", note: "In-store bills, after returns" },
  { id: "payments", name: "Payments", note: "Money received when the bill was made, before any return" },
];
const orders: [Order, string][] = [["top", "Highest"], ["up", "Went up most"], ["down", "Went down most"]];
const howMany = (tab: Tab, r: Row) => tab === "products" ? `${r.label} · ${quantity(r.count)} ${r.unit} sold` : tab === "groups" ? `${r.count} ${Number(r.count) === 1 ? "product" : "products"}` : `${r.count} ${Number(r.count) === 1 ? "bill" : "bills"}`;

/** Who and what the sales came from, each beside the compared period. */
export function ReportBreakdown({ report }: { report: Report }) {
  const [picked, setTab] = useState<Tab>("products"), [order, setOrder] = useState<Order>("top"), [find, setFind] = useState("");
  const shown = tabs.filter((t) => t.id !== "branches" || report.branches.length), tab = shown.find((t) => t.id === picked) || shown[0], sort = report.before ? order : "top";
  const words = tab.id === "products" ? find.trim().toLowerCase() : "";
  const rows = ranked(report[tab.id], sort).filter((r) => `${r.name} ${r.label || ""} ${r.group || ""}`.toLowerCase().includes(words));
  const most = Math.max(1, ...report[tab.id].map((r) => Math.max(Number(r.total), Number(r.before_total || 0))));
  const { rows: page, pager } = useLocalPage(rows, tab.id + sort + words + JSON.stringify(report.range));
  return (
    <Paper variant="outlined" component="section" className="panel">
      <div className="panel-head"><div><Typography variant="h6" component="h2">Where sales came from</Typography><p>{tab.note}</p></div></div>
      <div className="report-chips" role="group" aria-label="Show sales by">{shown.map((t) => <button type="button" key={t.id} aria-pressed={t === tab} onClick={() => setTab(t.id)}>{t.name}</button>)}</div>
      <div className="report-tools">
        {report.before && <div className="report-chips small" role="group" aria-label="Order">{orders.map(([id, name]) => <button type="button" key={id} aria-pressed={sort === id} onClick={() => setOrder(id)}>{name}</button>)}</div>}
        {tab.id === "products" && <TextField size="small" className="find" label="Find a product" value={find} onChange={(e) => setFind(e.target.value)} />}
      </div>
      {!rows.length && <p className="panel-empty">{words ? "No product matches." : sort === "up" ? "Nothing went up." : sort === "down" ? "Nothing went down." : "No sales in these dates."}</p>}
      <ol className="report-rows" key={tab.id + sort}>
        {page.map((r, i) => (
          <li key={r.id}>
            <b className="place">{(pager.page - 1) * pager.size + i + 1}</b>
            <span className="who"><strong>{r.name}</strong><small>{howMany(tab.id, r)}</small></span>
            <span className="much"><b>{money(r.total)}</b>{r.before_total !== null && <small>{money(r.before_total)} before <Change now={r.total} before={r.before_total} /></small>}</span>
            <span className="track" aria-hidden="true"><i style={{ width: `${Math.max(0, Number(r.total) / most) * 100}%` }} />{Number(r.before_total) > 0 && <em style={{ left: `${(Number(r.before_total) / most) * 100}%` }} />}</span>
          </li>
        ))}
      </ol>
      {rows.length > 10 && <PageControls pager={pager} />}
    </Paper>
  );
}
