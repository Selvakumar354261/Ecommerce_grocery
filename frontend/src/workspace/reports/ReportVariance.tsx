import { useState } from "react";
import { Paper, Typography } from "@mui/material";
import { money } from "../../lib/api";
import { compact, ticksFor } from "../../lib/chart";
import { axisLabel, varianceOf, type Line, type Measure, type Unit } from "../../lib/salesReport";
import { Change, Gap } from "./Change";
import { useColumns } from "./useColumns";

const SALES = 190, GAP = 170, TOP = 36, ZERO = TOP + SALES + 80;
const measures: [Measure, string][] = [["net", "Net sales"], ["pos", "In-store"], ["online", "Online"]];
const plural: Record<Unit, string> = { hour: "hours", day: "days", week: "weeks", month: "months" };

/** Both periods side by side, and under them how far each day, week or month is ahead or behind. The figures follow as children. */
export function ReportVariance({ lines, unit, dates, against, total, before, action, children }: {
  lines: Line[]; unit: Unit; dates: string; against: string; total: Record<Measure, string | number>; before: Record<Measure, string | number>; action?: React.ReactNode; children: React.ReactNode;
}) {
  const [measure, setMeasure] = useState<Measure>("net"), { active, leave, column, beside } = useColumns(lines.length);
  const { gaps, matched, ahead, behind, rise, fall } = varianceOf(lines, measure);
  const value = (l: Line) => Number(l[measure]), was = (l: Line) => Number(l.before?.[measure] ?? 0);
  const ticks = ticksFor(Math.max(0, ...lines.map((l) => Math.max(value(l), was(l))))), tall = (v: number) => (Math.max(0, v) / ticks[ticks.length - 1]) * SALES;
  const most = Math.max(0, ...gaps.map((g) => g ?? 0)), least = Math.max(0, ...gaps.map((g) => -(g ?? 0)));
  const step = ticksFor(Math.max(most, least))[1], up = Math.max(1, Math.ceil(most / step)), down = Math.ceil(least / step), one = (GAP / (up + down)) / step;
  const shown = active === null ? undefined : lines[active], gap = active === null ? null : gaps[active];
  const say = (i: number) => { const g = gaps[i]; return g === null ? "nothing to compare with" : g === 0 ? "the same" : `${money(Math.abs(g))} ${g > 0 ? "more" : "less"}`; };
  return (
    <Paper variant="outlined" component="section" className="panel report-variance">
      <div className="panel-head"><div><Typography variant="h6" component="h2">Comparison</Typography><p>{dates} against {against}</p></div>{action}</div>
      <div className="report-chips small" role="group" aria-label="Compare">{measures.map(([id, name]) => <button type="button" key={id} aria-pressed={measure === id} onClick={() => setMeasure(id)}>{name}</button>)}</div>
      <dl className="variance-facts">
        <div><dt>Difference in total</dt><dd><Gap now={total[measure]} before={before[measure]} /> <Change now={total[measure]} before={before[measure]} /></dd></div>
        <div><dt>Ahead</dt><dd>{ahead} of {matched} {plural[unit]}</dd></div>
        <div><dt>Behind</dt><dd>{behind} of {matched} {plural[unit]}</dd></div>
        {rise !== null && <div><dt>Biggest rise</dt><dd><Gap now={gaps[rise]!} before={0} /><small>{lines[rise].name}</small></dd></div>}
        {fall !== null && <div><dt>Biggest drop</dt><dd><Gap now={gaps[fall]!} before={0} /><small>{lines[fall].name}</small></dd></div>}
      </dl>
      <div className="chart-legend"><span><i className="key-pos" />{dates}</span><span><i className="key-other" />{against}</span></div>
      <div className="variance-plot" key={unit + measure + lines[0]?.key}>
        <h3>Sales</h3><h3 style={{ top: ZERO - 36 }}>Difference <span className="chart-legend"><span><i className="key-more" />More</span><span><i className="key-less" />Less</span></span></h3>
        {ticks.map((t) => <div key={t} className="plot-line" style={{ top: TOP + SALES - tall(t) }}><span>{compact(t)}</span></div>)}
        {Array.from({ length: up + down + 1 }, (_, i) => (up - i) * step).map((t) => <div key={t} className={"plot-line" + (t ? "" : " zero")} style={{ top: ZERO + (up * step - t) * one }}><span>{t > 0 ? "+" : t < 0 ? "−" : ""}{compact(Math.abs(t))}</span></div>)}
        <div className="plot-columns" style={{ height: ZERO + GAP + 10 }} role="group" aria-label="Comparison graph. Use the left and right arrow keys to move." onMouseLeave={leave}>
          {lines.map((l, i) => {
            const g = gaps[i], label = axisLabel(lines, i, unit);
            return (
              <div key={l.key} {...column(i)} className={"variance-column" + (active === i ? " active" : "")} aria-label={`${l.name}: ${money(value(l))}, compared with ${l.before ? money(was(l)) : "nothing"}, ${say(i)}`}>
                <div className="pair" style={{ height: SALES }}><i className="key-pos" style={{ height: tall(value(l)) }} /><i className="key-other" style={{ height: tall(was(l)) }} /></div>
                <small className={label.spare ? "spare" : undefined} style={{ top: TOP + SALES + 5 }}>{label.text}</small>
                {!!g && <i className={"gap " + (g > 0 ? "key-more" : "key-less")} style={{ height: Math.max(2, Math.abs(g) * one), top: ZERO + (g > 0 ? up * step - Math.max(g, 2 / one) : up * step) * one }} />}
              </div>
            );
          })}
          {shown && active !== null && (
            <div className="plot-tip" aria-hidden="true" style={{ top: TOP + 6, ...beside(active) }}>
              <strong>{gap === null ? "Nothing to compare" : <Gap now={value(shown)} before={was(shown)} />}</strong><span>{shown.name}</span>
              <div><i className="key-pos" /><b>{money(value(shown))}</b> These dates</div>
              {shown.before && <><div><i className="key-other" /><b>{money(was(shown))}</b> Before</div><Change now={value(shown)} before={was(shown)} /></>}
            </div>
          )}
        </div>
      </div>
      {children}
    </Paper>
  );
}
