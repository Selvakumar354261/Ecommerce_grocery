import { IconButton, MenuItem, TextField, Tooltip } from "@mui/material";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { PeriodCalendar } from "../../components/PeriodCalendar";
import { rangeOf, showRange, type Period, type Range } from "../../lib/period";
import { pickName, running, stepDay, titleOf, versusNames, type Versus, type View } from "../../lib/salesReport";

const views: [View, string][] = [["day", "Date"], ["week", "Week"], ["month", "Month"], ["custom", "Custom dates"]];

/** Which dates, and what to compare them with. */
export function ReportControls({ view, setView, day, setDay, custom, setCustom, versus, setVersus, setPicked, span, against, today }: {
  view: View; setView: (v: View) => void; day: string; setDay: (d: string) => void; custom: Period; setCustom: (p: Period) => void;
  versus: Versus; setVersus: (v: Versus) => void; setPicked: (p: Period) => void; span: Range; against: Range | null; today: string;
}) {
  const at = views.findIndex(([v]) => v === view), what = view === "day" ? "day" : view;
  return (
    <section className="report-controls" aria-label="Dates">
      <div className="report-views" role="group" aria-label="Show sales by" style={{ "--at": at } as React.CSSProperties}>
        <i aria-hidden="true" />
        {views.map(([v, name]) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{name}</button>)}
      </div>
      {view === "custom" ? <PeriodCalendar value={custom} today={today} onChange={setCustom} /> : (
        <div className="report-step">
          <Tooltip title={`Earlier ${what}`}><IconButton aria-label={`Earlier ${what}`} onClick={() => setDay(stepDay(view, day, -1))}><ChevronLeft /></IconButton></Tooltip>
          <PeriodCalendar one={{ name: titleOf(view, span, today), note: showRange(span) }} value={span} today={today} onChange={(p) => setDay(rangeOf(p, today).end)} />
          <Tooltip title={`Later ${what}`}><span><IconButton aria-label={`Later ${what}`} disabled={running(view, day, today)} onClick={() => { const next = stepDay(view, day, 1); setDay(next > today ? today : next); }}><ChevronRight /></IconButton></span></Tooltip>
        </div>
      )}
      <div className="report-versus">
        <TextField select size="small" label="Compare with" value={versus} onChange={(e) => setVersus(e.target.value as Versus)}>
          {versusNames[view].map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          <MenuItem value="pick">{pickName[view]}</MenuItem>
          <MenuItem value="none">Nothing</MenuItem>
        </TextField>
        {versus === "pick" && against ? <PeriodCalendar value={against} today={today} onChange={setPicked} one={view === "custom" ? undefined : { name: titleOf(view, against, today), note: showRange(against) }} /> : against && <small>{showRange(against)}</small>}
      </div>
    </section>
  );
}
