import { useState } from "react";
import { Button } from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import TrendingDown from "@mui/icons-material/TrendingDown";
import TrendingFlat from "@mui/icons-material/TrendingFlat";
import TrendingUp from "@mui/icons-material/TrendingUp";
import FiberNew from "@mui/icons-material/FiberNew";
import { money } from "../../lib/api";
import { comparePrice, type Bought, type Verdict } from "../../lib/bill";
import { day } from "../goods";

const icons = { dearer: TrendingUp, cheaper: TrendingDown, same: TrendingFlat, first: FiberNew };
const extra = (value: number) => (value === 0 ? money(0) : `${money(Math.abs(value))} ${value > 0 ? "more" : "less"}`);

/** This bill's price beside what was paid for the same product before. */
export function PriceCheck({ past, cost, quantity, unit, supplier, billDate }: { past?: Bought; cost: string; quantity: string; unit: string; supplier: number | null; billDate: string }) {
  const [open, setOpen] = useState(false), result = comparePrice(past, cost, quantity);
  if (!result) return null;
  const { verdict, change, percent, total } = result, Icon = icons[verdict], last = past?.recent[0];
  if (!past || !last) return <div className="price-check first"><p className="price-moved"><Icon />First purchase. There is no earlier price to compare.</p></div>;
  const same = past.recent.find((x) => x.supplier_id === supplier), lowest = past.lowest, saved = Number(cost) - Number(lowest.unit_cost);
  return (
    <div className={`price-check ${verdict}`}>
      <p className="price-moved"><Icon />{verdict === "same" ? "Same price as last time" : <>{money(Math.abs(change))} {change > 0 ? "more" : "less"} per {unit} than last time ({percent}%)<small>{extra(total)} for this quantity</small></>}</p>
      <dl>
        <div><dt>This bill</dt><dd>{money(cost)}</dd></div>
        <div><dt>Last time</dt><dd>{money(last.unit_cost)}</dd><small>{day(last.date)}, {last.supplier}</small></div>
        <div><dt>Average</dt><dd>{money(past.average)}</dd><small>{past.times} earlier {past.times === 1 ? "purchase" : "purchases"}</small></div>
        <div><dt>Lowest</dt><dd>{money(lowest.unit_cost)}</dd><small>{day(lowest.date)}, {lowest.supplier}</small></div>
      </dl>
      {same && same.id !== last.id && <p className="note">Last price from this supplier: <b>{money(same.unit_cost)}</b> on {day(same.date)}.</p>}
      {saved > 0 && lowest.supplier_id !== supplier && <p className="note">{lowest.supplier} sold it for {money(saved)} less per {unit} on {day(lowest.date)}.</p>}
      <Button size="small" aria-expanded={open} endIcon={<ExpandMore className={open ? "turned" : ""} />} onClick={() => setOpen(!open)}>{open ? "Hide price history" : "Price history"}</Button>
      {open && <History past={past} cost={cost} unit={unit} billDate={billDate} />}
    </div>
  );
}

function History({ past, cost, unit, billDate }: { past: Bought; cost: string; unit: string; billDate: string }) {
  const older = past.recent.slice(0, 7).reverse(), points = [...older.map((x) => ({ key: x.id, price: Number(x.unit_cost), when: day(x.date), who: x.supplier })), { key: 0, price: Number(cost), when: day(billDate) || "This bill", who: "This bill" }];
  const prices = points.map((p) => p.price), low = Math.min(...prices), high = Math.max(...prices), x = (i: number) => 7 + (i / (points.length - 1)) * 86, y = (v: number) => (high === low ? 62 : 98 - ((v - low) / (high - low)) * 66);
  const branches = new Set(past.recent.map((p) => p.branch)).size > 1;
  return (
    <div className="price-history">
      <svg className="price-line" width="100%" height="132" role="img" aria-label={`Price per ${unit} over time: ${points.map((p) => `${p.when} ${money(p.price)}`).join(", ")}`}>
        {points.slice(1).map((p, i) => <line key={p.key} x1={`${x(i)}%`} y1={y(points[i].price)} x2={`${x(i + 1)}%`} y2={y(p.price)} />)}
        {points.map((p, i) => { const now = i === points.length - 1, side = i === 0 ? "start" : now ? "end" : "middle";
          return <g key={p.key} className={now ? "now" : ""}><circle cx={`${x(i)}%`} cy={y(p.price)} r={now ? 7 : 5}><title>{`${p.when}, ${p.who}: ${money(p.price)}`}</title></circle>
            {(i === 0 || now || points.length <= 5) && <><text className="price" x={`${x(i)}%`} y={y(p.price) - 13} textAnchor={side}>{money(p.price)}</text><text x={`${x(i)}%`} y="126" textAnchor={side}>{now ? "This bill" : p.when}</text></>}</g>; })}
      </svg>
      <div className="price-scroll" tabIndex={0} role="region" aria-label="Earlier purchases">
        <table>
          <thead><tr><th scope="col">Date</th><th scope="col">Supplier</th><th scope="col">Quantity</th><th scope="col">Price per {unit}</th><th scope="col">This bill is</th></tr></thead>
          <tbody>{past.recent.map((p) => { const gap = Math.round((Number(cost) - Number(p.unit_cost)) * 100) / 100; return <tr key={p.id}><td>{day(p.date)}</td><td>{p.supplier}<small>{[p.bill && `Bill ${p.bill}`, branches && p.branch].filter(Boolean).join(" · ")}</small></td><td>{p.quantity} {unit}</td><td><b>{money(p.unit_cost)}</b></td><td className={gap > 0 ? "up" : gap < 0 ? "down" : ""}>{gap ? `${money(Math.abs(gap))} ${gap > 0 ? "more" : "less"}` : "the same"}</td></tr>; })}</tbody>
        </table>
      </div>
      {past.times > past.recent.length && <p className="note">The newest {past.recent.length} of {past.times} purchases are listed. The average and the lowest price count all of them.</p>}
    </div>
  );
}

const names: [Verdict, string][] = [["dearer", "Price went up"], ["cheaper", "Price went down"], ["same", "Same price"], ["first", "First purchase"]];
/** The whole bill beside the last prices. Tapping a box lists only those items. */
export function BillCompare({ results, picked, pick }: { results: { verdict: Verdict; total: number }[]; picked: Verdict | null; pick: (v: Verdict | null) => void }) {
  if (!results.length) return null;
  const known = results.filter((r) => r.verdict !== "first"), total = Math.round(known.reduce((s, r) => s + r.total, 0) * 100) / 100;
  return (
    <section className="bill-compare" aria-label="Compared with earlier purchases">
      <h3>Compared with earlier purchases</h3>
      <p>{!known.length ? "None of these products was bought before, so there is no earlier price yet." : total === 0 ? "These goods cost the same as at the last prices." : <>These goods cost <b className={total > 0 ? "up" : "down"}>{extra(total)}</b> than at the last prices.</>}</p>
      <div>{names.map(([id, name]) => { const count = results.filter((r) => r.verdict === id).length, Icon = icons[id]; return <button type="button" key={id} className={id} disabled={!count && picked !== id} aria-pressed={picked === id} onClick={() => pick(picked === id ? null : id)}><Icon /><b>{count}</b>{name}</button>; })}</div>
    </section>
  );
}
