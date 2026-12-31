import { useState } from "react";
import { Alert, Button, Paper, Typography } from "@mui/material";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loading } from "../../App";
import { CountUp } from "../../components/CountUp";
import { api, money } from "../../lib/api";
import { dayCount, rangeOf, showRange, type Period } from "../../lib/period";
import { compareWith, linesOf, spanOf, titleOf, uneven, unitsFor, versusNames, type Line, type Report, type Unit, type Versus, type View } from "../../lib/salesReport";
import { indiaDay } from "../../lib/salary";
import { Change, Gap } from "./Change";
import { ReportBills } from "./ReportBills";
import { ReportBreakdown } from "./ReportBreakdown";
import { ReportChart } from "./ReportChart";
import { ReportControls } from "./ReportControls";
import { ReportRegister } from "./ReportRegister";
import { ReportScene } from "./ReportScene";
import { ReportVariance } from "./ReportVariance";
import "./reports.css";

const unitName: Record<Unit, string> = { hour: "Hour", day: "Date", week: "Week", month: "Month" };
type Key = "net" | "pos" | "online" | "bills" | "orders" | "average" | "customers" | "returns" | "exchanged" | "offers" | "rewards" | "delivery";
const facts: { key: Key; name: string; count?: boolean; plain?: boolean }[] = [
  { key: "net", name: "Net sales" }, { key: "pos", name: "In-store sales" }, { key: "online", name: "Online sales" },
  { key: "bills", name: "In-store bills", count: true }, { key: "orders", name: "Online orders", count: true }, { key: "average", name: "Average bill" }, { key: "customers", name: "Customers", count: true },
  { key: "returns", name: "Goods returned", plain: true }, { key: "exchanged", name: "New goods given in exchange", plain: true }, { key: "offers", name: "Offer discounts given", plain: true }, { key: "rewards", name: "Reward discounts given", plain: true }, { key: "delivery", name: "Delivery charges", plain: true },
];

const plural = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

export function SalesReports({ branch }: { branch: number }) {
  const today = indiaDay();
  const [view, setView] = useState<View>("month"), [day, setDay] = useState(today), [custom, setCustom] = useState<Period>({ preset: "last30" });
  const [versus, setVersus] = useState<Versus>("before"), [picked, setPicked] = useState<Period | null>(null), [unit, setUnit] = useState<Unit>("day");
  const span = spanOf(view, day, rangeOf(custom, today), today), against = compareWith(view, versus, span, picked && rangeOf(picked, today), today);
  const place = branch ? { branch_id: String(branch) } : null;
  const dates = new URLSearchParams({ start: span.start, end: span.end, ...place }).toString();
  const full = new URLSearchParams({ start: span.start, end: span.end, ...(against ? { compare_start: against.start, compare_end: against.end } : {}), ...place }).toString();
  const query = useQuery({ queryKey: ["sales-report", "summary", full], queryFn: () => api<Report>(`/reports/sales/summary?${full}`), placeholderData: keepPreviousData, refetchInterval: span.end === today ? 60000 : false });
  const r = query.data;
  function change(next: View) {
    if (next === "custom") setCustom(view === "custom" ? custom : span);
    setView(next); setUnit("day"); if (next !== view) setPicked(null);
    if (versus !== "pick" && versus !== "none" && !versusNames[next].some(([id]) => id === versus)) setVersus("before");
  }
  function open(line: Line) {
    if (unit === "week" && (line.start !== spanOf("week", line.start, span, today).start || line.end !== spanOf("week", line.start, span, today).end)) { change("custom"); setCustom({ start: line.start, end: line.end }); }
    else { change(unit === "week" ? "week" : unit === "month" ? "month" : "day"); setDay(line.start); }
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  return (
    <div className="reports">
      <ReportControls {...{ view, setView: change, day, setDay, custom, setCustom, versus, setVersus, setPicked, span, against, today }} />
      {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Retry</Button>}>{query.error.message}</Alert>}
      {!r ? !query.isError && <Loading /> : <Loaded report={r} {...{ view, unit, setUnit, open, today, branch }} old={query.isPlaceholderData} excel={`/api/v1/reports/sales/export?${full}`} title={titleOf(view, span, today)} />}
      <ReportBills span={dates} dates={showRange(span)} branch={branch} />
    </div>
  );
}

function Loaded({ report: r, view, unit, setUnit, open, today, branch, old, excel, title }: { report: Report; view: View; unit: Unit; setUnit: (u: Unit) => void; open: (line: Line) => void; today: string; branch: number; old: boolean; excel: string; title: string }) {
  const now = r.now.total, before = r.before?.total ?? null, units = unitsFor(r.range), by = units.includes(unit) ? unit : units[0];
  const { lines, rest } = linesOf(r, by);
  // Hundreds of thin bars say little, so a long period is drawn by week while the table keeps every date.
  const drawn: Unit = by === "day" && lines.length > 62 ? "week" : by, bars = drawn === by ? lines : linesOf(r, drawn).lines;
  const best = lines.reduce<Line | null>((a, l) => (Number(l.net) > Number(a?.net ?? 0) ? l : a), null);
  const profit = r.profit?.[0], profitBefore = r.profit?.[1], covered = profit && Number(profit.sales) > 0 ? Math.min(100, Math.round((Number(profit.sales) / Number(profit.all_sales)) * 100)) : 0;
  const compared = r.compare ? showRange(r.compare) : "";
  const choose = units.length > 1 && <div className="report-chips small" role="group" aria-label="Add up by">{units.map((u) => <button type="button" key={u} aria-pressed={by === u} onClick={() => setUnit(u)}>{unitName[u]}</button>)}</div>;
  const tile = (key: Key, name: string, note: React.ReactNode, count = false) => (
    <Paper variant="outlined" className="metric"><span>{name}</span><strong><CountUp value={Number(now[key])} show={count ? undefined : money} /></strong>{before && <Change now={now[key]} before={before[key]} plain={key === "returns" || key === "offers"} />}<small>{note}</small></Paper>
  );
  return (
    <div className="report-body" aria-busy={old}>
      <section className="report-hero" aria-label="Net sales">
        <div>
          <h1>Sales & reports</h1>
          <strong><CountUp value={Number(now.net)} show={money} /></strong>
          <p>{title} · {showRange(r.range)}{r.range.end === today && view !== "day" && ", so far"}</p>
          {before && <p className="report-hero-change">{Number(before.net) > 0 ? <><Change now={now.net} before={before.net} />{Number(now.net) === Number(before.net) ? " as" : " than"} {money(before.net)} on {compared}</> : `Nothing was sold on ${compared}`}</p>}
          {best && <p>Best {by === "hour" ? "hour" : by}: {best.name}, {money(best.net)}</p>}
          <Button variant="contained" href={excel} startIcon={<DownloadOutlined />}>Download Excel</Button>
        </div>
        <ReportScene />
      </section>
      {before && view === "day" && r.range.end === today && <Alert severity="info">Today is not over yet, and it is compared with a whole day. The hour wise table below shows how each hour is going.</Alert>}
      {before && r.compare && uneven(r.range, r.compare) && <Alert severity="warning">
        {plural(dayCount(r.range))} {dayCount(r.range) === 1 ? "is" : "are"} compared with {plural(dayCount(r.compare))}, so the totals are not like for like. Sales per day: {money(Number(now.net) / dayCount(r.range))} against {money(Number(before.net) / dayCount(r.compare))}. <Change now={Number(now.net) / dayCount(r.range)} before={Number(before.net) / dayCount(r.compare)} />
      </Alert>}
      <div className="metric-grid">
        {tile("pos", "In-store", `${now.bills.toLocaleString("en-IN")} ${now.bills === 1 ? "bill" : "bills"}`)}
        {tile("online", "Online", `${now.orders.toLocaleString("en-IN")} completed ${now.orders === 1 ? "order" : "orders"}`)}
        {tile("average", "Average bill", "In-store and online together")}
        {tile("customers", "Customers", "Counted by mobile number", true)}
        {tile("returns", "Goods returned", "Already taken off the sales")}
        {!!profit && covered > 0 && <Paper variant="outlined" className="metric"><span>Estimated profit</span><strong><CountUp value={Number(profit.amount)} show={money} /></strong>{profitBefore && Number(profitBefore.sales) > 0 && <Change now={profit.amount} before={profitBefore.amount} />}<small>{covered < 100 ? `From ${covered}% of sales; the rest has no cost price` : "At today's cost prices, before expenses"}</small></Paper>}
      </div>
      {before && <ReportVariance lines={bars} unit={drawn} dates={showRange(r.range)} against={compared} total={now} before={before} action={choose}>
          <div className="report-scroll" tabIndex={0} role="region" aria-label="Figures for both periods">
            <table className="report-table facts">
              <thead><tr><th scope="col">Figure</th><th scope="col">{showRange(r.range)}</th><th scope="col">{compared}</th><th scope="col">Difference</th></tr></thead>
              <tbody>{facts.filter((f) => Number(now[f.key]) || Number(before[f.key])).map((f) => { const show = (v: string | number) => (f.count ? Number(v).toLocaleString("en-IN") : money(v)); return <tr key={f.key}><th scope="row">{f.name}</th><td><strong>{show(now[f.key])}</strong></td><td>{show(before[f.key])}</td><td><Gap now={now[f.key]} before={before[f.key]} count={f.count} /> <Change now={now[f.key]} before={before[f.key]} plain={f.plain} /></td></tr>; })}</tbody>
            </table>
          </div>
      </ReportVariance>}
      {!before && <ReportChart lines={bars} unit={drawn} dates={showRange(r.range)} action={choose} />}
      <ReportRegister lines={lines} rest={rest} unit={by} total={now} before={before} onOpen={open} action={choose} />
      {before && <ReportChart lines={bars} unit={drawn} dates={showRange(r.range)} />}
      <ReportBreakdown key={branch} report={r} />
    </div>
  );
}
