import { Paper, Typography } from "@mui/material";
import { PageControls, useLocalPage } from "../../components/pagination";
import { money } from "../../lib/api";
import { showRange } from "../../lib/period";
import type { Line, Totals, Unit } from "../../lib/salesReport";
import { Change, Gap } from "./Change";

const titles: Record<Unit, string> = { hour: "Hour wise sales", day: "Date wise sales", week: "Week wise sales", month: "Month wise sales" };
const discount = (t: Totals) => Number(t.offers) + Number(t.rewards);
const less = (value: number) => (value ? money(value) : "–");

/** Every hour, date, week or month with its figures, and a total that matches the top of the page. */
export function ReportRegister({ lines, rest, unit, total, before, onOpen, action }: {
  lines: Line[]; rest: { range: { start: string; end: string }; totals: Totals } | null; unit: Unit; total: Totals; before: Totals | null; onOpen: (line: Line) => void; action?: React.ReactNode;
}) {
  const { rows, pager } = useLocalPage(unit === "hour" ? lines : [...lines].reverse(), unit + lines[0]?.key + lines.length);
  return (
    <Paper variant="outlined" component="section" className="panel">
      <div className="panel-head"><div><Typography variant="h6" component="h2">{titles[unit]}</Typography><p>{unit === "hour" ? "When the shop sold the most" : "Tap a line to open those dates"}</p></div>{action}</div>
      <div className="report-scroll" tabIndex={0} role="region" aria-label={titles[unit]}>
        <table className="report-table">
          <thead><tr><th scope="col">{unit === "hour" ? "Time" : unit === "day" ? "Date" : "Dates"}</th><th scope="col">Bills</th><th scope="col">In-store</th><th scope="col">Online</th><th scope="col">Returned</th><th scope="col">Discounts</th><th scope="col">Net sales</th>{before && <><th scope="col">Compared</th><th scope="col">Difference</th><th scope="col">Change</th></>}</tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.key} className={l.bills + l.orders ? "" : "quiet"}>
                <th scope="row">{unit === "hour" ? l.name : <button type="button" onClick={() => onOpen(l)}>{l.name}</button>}</th>
                <td>{l.bills + l.orders || "–"}</td><td>{money(l.pos)}</td><td>{money(l.online)}</td><td>{less(Number(l.returns))}</td><td>{less(discount(l))}</td><td><strong>{money(l.net)}</strong></td>
                {before && <><td>{l.before ? money(l.before.net) : "–"}</td><td>{l.before ? <Gap now={l.net} before={l.before.net} /> : "–"}</td><td>{l.before && <Change now={l.net} before={l.before.net} />}</td></>}
              </tr>
            ))}
            {rest && <tr className="quiet"><th scope="row">Only in the other period: {showRange(rest.range)}</th><td colSpan={6} /><td>{money(rest.totals.net)}</td><td /><td /></tr>}
          </tbody>
          <tfoot><tr><th scope="row">Total</th><td>{total.bills + total.orders}</td><td>{money(total.pos)}</td><td>{money(total.online)}</td><td>{less(Number(total.returns))}</td><td>{less(discount(total))}</td><td><strong>{money(total.net)}</strong></td>{before && <><td>{money(before.net)}</td><td><Gap now={total.net} before={before.net} /></td><td><Change now={total.net} before={before.net} /></td></>}</tr></tfoot>
        </table>
      </div>
      {lines.length > 25 && <PageControls pager={pager} />}
    </Paper>
  );
}
