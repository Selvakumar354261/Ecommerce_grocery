import { useRef, useState } from "react";
import { Button, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { money } from "../api";
import type { Dashboard } from "../types";
import { groupTrend, showDay, showRange, type Bar } from "../period";

const HEIGHT = 210;
const compact = (value: number) =>
  "₹" + new Intl.NumberFormat("en-IN", { notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);

/** Round axis steps (1, 2, 2.5 or 5 × a power of ten) covering the largest day. */
function ticksFor(max: number) {
  const rough = Math.max(max, 4) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((x) => x * power).find((x) => x >= rough)!;
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

const spent = { day: "Day by day", week: "Week by week", month: "Month by month" };
const sold = { day: "Daily sales", week: "Weekly sales", month: "Monthly sales" };

/** Sales by default; with `one`, a single amount per day (kept in `pos`), used for expenses. */
export function SalesChart({ trend, one = false }: { trend: Dashboard["trend"]; one?: boolean }) {
  const [active, setActive] = useState<number | null>(null),
    [table, setTable] = useState(false);
  const focused = useRef<number | null>(null);
  const columns = useRef<(HTMLDivElement | null)[]>([]);
  const titles = one ? spent : sold;
  const { unit, bars: rows } = groupTrend(trend);
  const ticks = ticksFor(Math.max(0, ...rows.map((r) => r.total)));
  const top = ticks[ticks.length - 1];
  const height = (value: number) => (Math.max(0, value) / top) * HEIGHT;
  const every = Math.ceil(rows.length / 7);
  const best = rows.reduce((a, r, i) => (r.total > rows[a].total ? i : a), 0);
  const current = active === null ? undefined : rows[active];
  const full = (r: Bar) => (unit === "day" ? showDay(r.start, { weekday: "long", day: "numeric", month: "short" }) : showRange(r));
  const axis = (r: Bar) => showDay(r.start, unit === "month" ? { month: "short", year: "2-digit" } : unit === "week" || rows.length > 7 ? { day: "numeric", month: "short" } : { weekday: "short", day: "numeric" });
  function move(event: React.KeyboardEvent, index: number) {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: rows.length - 1 }[event.key];
    if (event.key === "Escape") setActive(null);
    if (next === undefined || !rows[next]) return;
    event.preventDefault();
    columns.current[next]?.focus();
  }
  return (
    <Paper variant="outlined" className="panel chart-panel">
      <div className="panel-head">
        <div>
          <Typography variant="h6" component="h2">{titles[unit]}</Typography>
          <p>{one ? "Money spent" : "In-store bills and completed online orders"}{trend.length > 0 && `, ${showRange({ start: trend[0].day, end: trend[trend.length - 1].day })}`}</p>
        </div>
        <Button size="small" onClick={() => setTable(!table)} aria-pressed={table}>{table ? "Show chart" : "Show table"}</Button>
      </div>
      {table ? (
        <div className="chart-table">
          <Table size="small">
            <TableHead><TableRow><TableCell>{unit === "day" ? "Day" : "Dates"}</TableCell>{!one && <><TableCell align="right">In-store</TableCell><TableCell align="right">Online</TableCell></>}<TableCell align="right">Total</TableCell></TableRow></TableHead>
            <TableBody>{[...rows].reverse().map((r) => <TableRow key={r.start}><TableCell>{unit === "day" ? showDay(r.start, { weekday: "short", day: "numeric", month: "short" }) : showRange(r)}</TableCell>{!one && <><TableCell align="right">{money(r.pos)}</TableCell><TableCell align="right">{money(r.online)}</TableCell></>}<TableCell align="right"><strong>{money(r.total)}</strong></TableCell></TableRow>)}</TableBody>
          </Table>
        </div>
      ) : (
        <>
          {!one && <div className="chart-legend"><span><i className="key-pos" />In-store</span><span><i className="key-online" />Online</span></div>}
          <div className="plot" style={{ height: HEIGHT + 52 }}>
            {ticks.map((t) => <div key={t} className="plot-line" style={{ bottom: 28 + height(t) }}><span>{compact(t)}</span></div>)}
            <div className="plot-columns" role="group" aria-label={`${titles[unit]}. Use the left and right arrow keys to move between bars.`} onMouseLeave={() => setActive(focused.current)}>
              {rows.map((r, i) => (
                <div
                  key={r.start}
                  ref={(node) => { columns.current[i] = node; }}
                  className={"plot-column" + (active === i ? " active" : "")}
                  role="img"
                  tabIndex={i === (active ?? rows.length - 1) ? 0 : -1}
                  aria-label={`${full(r)}: total ${money(r.total)}${one ? "" : `, in-store ${money(r.pos)}, online ${money(r.online)}`}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => { focused.current = i; setActive(i); }}
                  onBlur={() => { focused.current = null; setActive(null); }}
                  onKeyDown={(e) => move(e, i)}
                >
                  {i === best && r.total > 0 && active === null && <b>{compact(r.total)}</b>}
                  {r.online > 0 && <span className="bar-online" style={{ height: Math.max(2, height(r.online)) }} />}
                  {r.pos > 0 && <span className={"bar-pos" + (r.online > 0 ? "" : " bar-top")} style={{ height: Math.max(2, height(r.pos)) }} />}
                  <small>{(rows.length - 1 - i) % every === 0 ? axis(r) : ""}</small>
                </div>
              ))}
              {current && active !== null && (
                <div className="plot-tip" aria-hidden="true" style={{ bottom: Math.min(height(current.total) + 38, HEIGHT - 50), ...(active < rows.length / 2 ? { left: `calc(${((active + 1) / rows.length) * 100}% + 4px)` } : { right: `calc(${((rows.length - active) / rows.length) * 100}% + 4px)` }) }}>
                  <strong>{money(current.total)}</strong>
                  <span>{full(current)}</span>
                  {!one && <><div><i className="key-pos" /><b>{money(current.pos)}</b> In-store</div>
                  <div><i className="key-online" /><b>{money(current.online)}</b> Online</div></>}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </Paper>
  );
}
