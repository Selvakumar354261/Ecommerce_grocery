import { Paper, Typography } from "@mui/material";
import { money } from "../../lib/api";
import { compact, ticksFor } from "../../lib/chart";
import { axisLabel, type Line, type Unit } from "../../lib/salesReport";
import { useColumns } from "./useColumns";

const HEIGHT = 290;
const titles: Record<Unit, string> = { hour: "Hour by hour", day: "Day by day", week: "Week by week", month: "Month by month" };

/** In-store and online sales stacked. */
export function ReportChart({ lines, unit, dates, action }: { lines: Line[]; unit: Unit; dates: string; action?: React.ReactNode }) {
  const { active, leave, column, beside } = useColumns(lines.length);
  const value = (l: Line) => Number(l.net);
  const ticks = ticksFor(Math.max(0, ...lines.map(value))), top = ticks[ticks.length - 1];
  const height = (v: number) => (Math.max(0, v) / top) * HEIGHT;
  const best = lines.reduce((a, l, i) => (value(l) > value(lines[a]) ? i : a), 0), shown = active === null ? undefined : lines[active];
  return (
    <Paper variant="outlined" className="panel report-chart">
      <div className="panel-head"><div><Typography variant="h6" component="h2">{titles[unit]}</Typography><p>{dates}</p></div>{action}</div>
      <div className="chart-legend"><span><i className="key-pos" />In-store</span><span><i className="key-online" />Online</span></div>
      <div className="plot" style={{ height: HEIGHT + 52 }}>
        {ticks.map((t) => <div key={t} className="plot-line" style={{ bottom: 28 + height(t) }}><span>{compact(t)}</span></div>)}
        <div className="plot-columns" key={unit + lines[0]?.key} role="group" aria-label={`${titles[unit]}. Use the left and right arrow keys to move between bars.`} onMouseLeave={leave}>
          {lines.map((l, i) => { const label = axisLabel(lines, i, unit); return (
            <div key={l.key} {...column(i)} className={"plot-column" + (active === i ? " active" : "")}
              aria-label={`${l.name}: ${money(l.net)}, in-store ${money(l.pos)}, online ${money(l.online)}`}>
              {i === best && value(l) > 0 && active === null && <b>{compact(value(l))}</b>}
              {Number(l.online) > 0 && <span className="bar-online" style={{ height: Math.max(2, height(Number(l.online))) }} />}
              {Number(l.pos) > 0 && <span className={"bar-pos" + (Number(l.online) > 0 ? "" : " bar-top")} style={{ height: Math.max(2, height(Number(l.pos))) }} />}
              <small className={label.spare ? "spare" : undefined}>{label.text}</small>
            </div>
          ); })}
          {shown && active !== null && (
            <div className="plot-tip" aria-hidden="true" style={{ bottom: Math.min(height(value(shown)) + 38, HEIGHT - 80), ...beside(active) }}>
              <strong>{money(shown.net)}</strong><span>{shown.name}</span>
              <div><i className="key-pos" /><b>{money(shown.pos)}</b> In-store</div>
              <div><i className="key-online" /><b>{money(shown.online)}</b> Online</div>
            </div>
          )}
        </div>
      </div>
    </Paper>
  );
}
