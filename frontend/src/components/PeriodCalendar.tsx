import { useEffect, useRef, useState } from "react";
import { Button, IconButton, Popover } from "@mui/material";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import ExpandMore from "@mui/icons-material/ExpandMore";
import { addDays, addMonths, dayCount, MAX_DAYS, monthEnd, monthStart, monthWeeks, periodName, presets, rangeOf, showDay, showRange, type Period } from "../lib/period";
import "./period-calendar.css";

const FIRST_DAY = "2000-01-01";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = Array.from({ length: 12 }, (_, i) => showDay(`2024-${String(i + 1).padStart(2, "0")}-01`, { month: "long" }));

/** Button that opens quick choices and a month calendar for picking one day or a range. With `one`, a single tap on a day is the answer. */
export function PeriodCalendar({ value, today, onChange, one }: { value: Period; today: string; onChange: (period: Period) => void; one?: { name: string; note?: string } }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const range = rangeOf(value, today), preset = "preset" in value ? value.preset : null;
  return (
    <>
      <Button variant="outlined" className="period-button" aria-haspopup="dialog" aria-expanded={!!anchor} startIcon={<CalendarMonthOutlined />} endIcon={<ExpandMore />} onClick={(e) => setAnchor(e.currentTarget)}>
        {one ? <span>{one.name}{one.note && <small>{one.note}</small>}</span> : <span>{periodName(value, today)}{preset && <small>{showRange(range)}</small>}</span>}
      </Button>
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { className: "period-panel", role: "dialog", "aria-label": "Choose dates" } }}>
        <Picker one={!!one} value={value} today={today} close={() => setAnchor(null)} onChange={(next) => { onChange(next); setAnchor(null); }} />
      </Popover>
    </>
  );
}

function Picker({ value, today, onChange, close, one }: { value: Period; today: string; onChange: (period: Period) => void; close: () => void; one: boolean }) {
  const current = rangeOf(value, today);
  const [start, setStart] = useState(current.start), [end, setEnd] = useState<string | null>(current.end);
  const [month, setMonth] = useState(monthStart(current.end)), [focus, setFocus] = useState(current.end), [hover, setHover] = useState<string | null>(null);
  const grid = useRef<HTMLTableElement>(null), moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus, month]);
  // While the second day is still open, show what the range would be under the pointer or keyboard.
  const other = end ?? hover ?? start;
  const shown = other < start ? { start: other, end: start } : { start, end: other };
  const chosen = { start, end: end ?? start };
  const length = dayCount(chosen), tooLong = length > MAX_DAYS;
  const year = Number(month.slice(0, 4)), monthNumber = Number(month.slice(5, 7));
  const oldest = Math.min(Number(today.slice(0, 4)) - 9, year);
  function show(next: string) {
    const first = monthStart(next > today ? today : next < FIRST_DAY ? FIRST_DAY : next);
    setMonth(first);
    if (monthStart(focus) !== first) setFocus(monthEnd(first) < today ? first : monthStart(today) === first ? today : first);
  }
  function pick(day: string) {
    if (one) { onChange({ start: day, end: day }); return; }
    setFocus(day); setHover(null);
    if (end !== null) { setStart(day); setEnd(null); }
    else if (day < start) { setEnd(start); setStart(day); }
    else setEnd(day);
  }
  function press(e: React.KeyboardEvent) {
    const weekday = new Date(focus + "T00:00:00Z").getUTCDay();
    const moves: Record<string, () => string> = { ArrowLeft: () => addDays(focus, -1), ArrowRight: () => addDays(focus, 1), ArrowUp: () => addDays(focus, -7), ArrowDown: () => addDays(focus, 7), PageUp: () => addMonths(focus, -1), PageDown: () => addMonths(focus, 1), Home: () => addDays(focus, -weekday), End: () => addDays(focus, 6 - weekday) };
    const next = moves[e.key]?.();
    if (!next) return;
    e.preventDefault();
    const day = next > today ? today : next < FIRST_DAY ? FIRST_DAY : next;
    moveFocus.current = true;
    setFocus(day); setMonth(monthStart(day)); setHover(day);
  }
  return (
    <>
      <div className="period-body">
        {!one && <div className="period-presets" role="group" aria-label="Quick choices">
          {presets.map((p) => <button type="button" key={p.id} aria-pressed={"preset" in value && value.preset === p.id && start === current.start && end === current.end} onClick={() => onChange({ preset: p.id })}>{p.name}</button>)}
        </div>}
        <div className="period-calendar">
          <div className="period-month">
            <IconButton size="small" aria-label="Previous month" disabled={month <= FIRST_DAY} onClick={() => show(addMonths(month, -1))}><ChevronLeft /></IconButton>
            <div>
              <select aria-label="Month" value={monthNumber} onChange={(e) => show(`${year}-${e.target.value.padStart(2, "0")}-01`)}>{MONTHS.map((name, i) => <option key={name} value={i + 1} disabled={`${year}-${String(i + 1).padStart(2, "0")}-01` > today}>{name}</option>)}</select>
              <select aria-label="Year" value={year} onChange={(e) => show(`${e.target.value}${month.slice(4)}`)}>{Array.from({ length: Number(today.slice(0, 4)) - oldest + 1 }, (_, i) => Number(today.slice(0, 4)) - i).map((y) => <option key={y}>{y}</option>)}</select>
            </div>
            <IconButton size="small" aria-label="Next month" disabled={month >= monthStart(today)} onClick={() => show(addMonths(month, 1))}><ChevronRight /></IconButton>
          </div>
          <table ref={grid} aria-label={showDay(month, { month: "long", year: "numeric" })} onKeyDown={press} onMouseLeave={() => setHover(null)}>
            <thead><tr>{WEEKDAYS.map((d) => <th key={d} scope="col" abbr={d}>{d.slice(0, 2)}</th>)}</tr></thead>
            <tbody>
              {monthWeeks(month).map((week, i) => <tr key={i}>{week.map((day, j) => {
                if (!day) return <td key={j} />;
                const inside = day >= shown.start && day <= shown.end, edge = day === shown.start || day === shown.end;
                return (
                  <td key={j} className={[inside && "inside", day === shown.start && "first", day === shown.end && "last"].filter(Boolean).join(" ")}>
                    <button type="button" data-day={day} tabIndex={day === focus ? 0 : -1} disabled={day > today} className={edge ? "edge" : ""} aria-pressed={inside} aria-current={day === today ? "date" : undefined}
                      aria-label={showDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} onClick={() => pick(day)} onMouseEnter={() => setHover(day)}>{Number(day.slice(8))}</button>
                  </td>
                );
              })}</tr>)}
            </tbody>
          </table>
        </div>
      </div>
      {!one && <div className="period-foot">
        <p role="status">{tooLong ? <b className="wrong">Choose up to one year.</b> : <><b>{showRange(chosen)}</b><small>{end === null ? "Pick the last day, or apply this one day" : length === 1 ? "1 day" : `${length} days`}</small></>}</p>
        <Button onClick={close}>Cancel</Button>
        <Button variant="contained" disabled={tooLong} onClick={() => onChange(chosen)}>Apply</Button>
      </div>}
    </>
  );
}
