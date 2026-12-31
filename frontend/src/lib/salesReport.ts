/** Dates, comparisons and wording for Sales & reports. The figures themselves come from the server. */
import { addDays, addMonths, dayCount, monthEnd, monthStart, showDay, showRange, type Range } from "./period.ts";

export type View = "day" | "week" | "month" | "custom";
export type Unit = "hour" | "day" | "week" | "month";
export type Versus = "before" | "week" | "year" | "pick" | "none";
type Figure = "net" | "pos" | "online" | "returns" | "exchanged" | "offers" | "rewards" | "delivery";
export type Totals = Record<Figure, string | number> & { bills: number; orders: number };
export type Figures = { total: Totals & { average: string | number; customers: number }; days: (Totals & { day: string })[]; hours: (Totals & { hour: number })[] };
export type Row = { id: number | string; name: string; count: string | number; total: string | number; before_count: string | number | null; before_total: string | number | null; label?: string; unit?: string; group?: string };
export type Profit = { amount: string | number; sales: string | number; all_sales: string | number } | null;
export type Report = { range: Range; compare: Range | null; now: Figures; before: Figures | null; products: Row[]; groups: Row[]; payments: Row[]; cashiers: Row[]; branches: Row[]; profit?: Profit[] };
export type Bill = { kind: "pos" | "online"; id: number; number: string; created_at: string; branch: string; customer: string; mobile: string; cashier: string | null; payment: string; discount: string | number; delivery: string | number; billed: string | number; returned: string | number; exchanged: string | number; net: string | number };

/** Weeks run Sunday to Saturday, like the calendar. */
export const weekStart = (day: string) => addDays(day, -new Date(day + "T00:00:00Z").getUTCDay());

/** The whole day, week or month around a date. */
export function wholeOf(view: "day" | "week" | "month", day: string): Range {
  if (view === "day") return { start: day, end: day };
  if (view === "week") return { start: weekStart(day), end: addDays(weekStart(day), 6) };
  return { start: monthStart(day), end: monthEnd(day) };
}
const until = (r: Range, today: string): Range => ({ start: r.start, end: r.end > today ? today : r.end });
/** The dates to show: a running week or month stops at today. */
export const spanOf = (view: View, day: string, custom: Range, today: string) => (view === "custom" ? custom : until(wholeOf(view, day), today));
export const running = (view: View, day: string, today: string) => view !== "custom" && wholeOf(view, day).end >= today;
export const stepDay = (view: "day" | "week" | "month", day: string, by: number) => (view === "month" ? addMonths(monthStart(day), by) : addDays(day, by * (view === "week" ? 7 : 1)));

export const versusNames: Record<View, [Versus, string][]> = {
  day: [["before", "The day before"], ["week", "Same day last week"], ["year", "Same date last year"]],
  week: [["before", "The week before"], ["year", "Same week last year"]],
  month: [["before", "The month before"], ["year", "Same month last year"]],
  custom: [["before", "The same number of days before"], ["year", "Same dates last year"]],
};

export const pickName: Record<View, string> = { day: "Another day I choose", week: "Another week I choose", month: "Another month I choose", custom: "Dates I choose" };

/**
 * What to compare with. A month that is still running is compared with the same first days of the other month.
 * `picked` is any day of the chosen day, week or month, or the exact dates for custom dates; until something is picked it is the period before.
 */
export function compareWith(view: View, versus: Versus, span: Range, picked: Range | null, today: string): Range | null {
  if (versus === "none") return null;
  const days = dayCount(span);
  if (versus === "pick" && picked) {
    if (view === "custom") return picked;
    const other = until(wholeOf(view, picked.end), today), same = addDays(other.start, days - 1);
    return span.end === wholeOf(view, span.start).end || same > other.end ? other : { start: other.start, end: same };
  }
  if (view === "month") {
    const start = addMonths(span.start, versus === "year" ? -12 : -1), last = monthEnd(start);
    const same = addDays(start, days - 1);
    return { start, end: span.end === monthEnd(span.end) || same > last ? last : same };
  }
  // 52 whole weeks back, so Sundays meet Sundays.
  const back = view === "week" ? (versus === "year" ? 364 : 7) : versus === "week" ? 7 : days;
  if (versus === "year" && view !== "week") return { start: addMonths(span.start, -12), end: addMonths(span.end, -12) };
  return { start: addDays(span.start, -back), end: addDays(span.end, -back) };
}

export function titleOf(view: View, span: Range, today: string): string {
  if (view === "day") return span.start === today ? "Today" : span.start === addDays(today, -1) ? "Yesterday" : showDay(span.start, { weekday: "long" });
  if (view === "week") return weekStart(today) === span.start ? "This week" : weekStart(addDays(today, -7)) === span.start ? "Last week" : "Week";
  if (view === "month") return showDay(span.start, { month: "long", year: "numeric" });
  return dayCount(span) === 1 ? "One day" : `${dayCount(span)} days`;
}

/** Periods of clearly different length; months of 28 to 31 days still count as alike. */
export function uneven(a: Range, b: Range): boolean {
  const x = dayCount(a), y = dayCount(b);
  return Math.max(x, y) / Math.min(x, y) > 1.15;
}

export type Change = { text: string; way: "up" | "down" | "same" } | null;
/** "12% more", "New" when there was nothing before, or null when there is nothing to compare. */
export function changeOf(now: string | number, before: string | number | null | undefined): Change {
  if (before === null || before === undefined) return null;
  const a = Number(now), b = Number(before);
  if (a === 0 && b === 0) return null;
  if (a === b) return { text: "Same", way: "same" };
  if (b <= 0) return a > b ? { text: "New", way: "up" } : { text: "Less", way: "down" };
  const part = Math.abs(((a - b) / b) * 100), shown = part >= 10 ? Math.round(part) : Math.round(part * 10) / 10;
  return { text: `${shown < 0.1 ? "Under 0.1" : shown.toLocaleString("en-IN")}% ${a > b ? "more" : "less"}`, way: a > b ? "up" : "down" };
}

export type Line = Totals & { key: string; name: string; start: string; end: string; before: Totals | null };
const FIGURES = ["net", "pos", "online", "returns", "exchanged", "offers", "rewards", "delivery", "bills", "orders"] as const;
export function addUp(rows: Totals[]): Totals {
  const out = Object.fromEntries(FIGURES.map((k) => [k, 0])) as Record<(typeof FIGURES)[number], number>;
  // Whole paise, so long sums do not drift.
  for (const r of rows) for (const k of FIGURES) out[k] += Math.round(Number(r[k]) * 100);
  for (const k of FIGURES) out[k] /= 100;
  return out;
}

export function unitsFor(span: Range): Unit[] {
  const n = dayCount(span);
  return n === 1 ? ["hour"] : n <= 7 ? ["day"] : n <= 31 ? ["day", "week"] : ["day", "week", "month"];
}
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

/**
 * One line per hour, day, week or month. Each is compared with the days at the same place in the other period,
 * so a part week is never set against a whole one. `rest` holds days of the other period left without a partner.
 */
export function linesOf(report: Pick<Report, "now" | "before">, unit: Unit): { lines: Line[]; rest: { range: Range; totals: Totals } | null } {
  const { now, before } = report;
  if (unit === "hour") {
    const busy = now.hours.map((h, i) => [h, before?.hours[i]].some((x) => x && (x.bills || x.orders)));
    const first = Math.min(9, ...busy.flatMap((b, i) => (b ? [i] : []))), last = Math.max(20, ...busy.flatMap((b, i) => (b ? [i] : [])));
    return { rest: null, lines: now.hours.slice(first, last + 1).map((h) => ({ ...addUp([h]), key: String(h.hour), name: `${hourName(h.hour)} – ${hourName((h.hour + 1) % 24)}`, start: now.days[0].day, end: now.days[0].day, before: before ? addUp([before.hours[h.hour]]) : null })) };
  }
  const groups = new Map<string, number[]>();
  now.days.forEach((d, i) => {
    const key = unit === "day" ? d.day : unit === "week" ? weekStart(d.day) : monthStart(d.day);
    groups.set(key, [...(groups.get(key) || []), i]);
  });
  const lines = [...groups].map(([key, places]) => {
    const start = now.days[places[0]].day, end = now.days[places[places.length - 1]].day;
    const others = before ? places.flatMap((i) => (before.days[i] ? [before.days[i]] : [])) : [];
    const name = unit === "day" ? `${showDay(start, { weekday: "short" })}, ${showRange({ start, end })}` : unit === "month" && start === monthStart(start) && end === monthEnd(end) ? showDay(start, { month: "long", year: "numeric" }) : showRange({ start, end });
    return { ...addUp(places.map((i) => now.days[i])), key, name, start, end, before: others.length ? addUp(others) : null };
  });
  const left = before?.days.slice(now.days.length) || [];
  return { lines, rest: left.length ? { range: { start: left[0].day, end: left[left.length - 1].day }, totals: addUp(left) } : null };
}

export type Measure = "net" | "pos" | "online";
/** How far each line is ahead (+) or behind (−) in rupees; null where the other period has no such day. */
export function varianceOf(lines: Line[], measure: Measure) {
  const gaps = lines.map((l) => (l.before ? (Math.round(Number(l[measure]) * 100) - Math.round(Number(l.before[measure]) * 100)) / 100 : null));
  const far = (sign: 1 | -1) => gaps.reduce<number | null>((best, g, i) => ((g ?? 0) * sign > (best === null ? 0 : gaps[best]! * sign) ? i : best), null);
  return { gaps, matched: gaps.filter((g) => g !== null).length, ahead: gaps.filter((g) => (g ?? 0) > 0).length, behind: gaps.filter((g) => (g ?? 0) < 0).length, rise: far(1), fall: far(-1) };
}

/** The words under a bar. Only about eight are written, and `spare` ones are left out on a phone. */
export function axisLabel(lines: Line[], i: number, unit: Unit): { text: string; spare: boolean } {
  const every = Math.ceil(lines.length / 8), place = lines.length - 1 - i, line = lines[i];
  if (place % every) return { text: "", spare: false };
  const text = unit === "hour" ? line.name.split(" – ")[0] : showDay(line.start, unit === "month" ? { month: "short", year: "2-digit" } : lines.length <= 7 && unit === "day" ? { weekday: "short", day: "numeric" } : { day: "numeric", month: "short" });
  return { text, spare: every > 1 && lines.length > 6 * every && (place / every) % 2 === 1 };
}

export type Order = "top" | "up" | "down";
const moved = (r: Row) => Number(r.total) - Number(r.before_total ?? 0);
/** Biggest first, or what rose or fell the most in rupees. */
export function ranked(rows: Row[], order: Order): Row[] {
  if (order === "top") return rows.filter((r) => Number(r.total) !== 0 || Number(r.count) !== 0);
  return rows.filter((r) => (order === "up" ? moved(r) > 0 : moved(r) < 0)).sort((a, b) => (order === "up" ? moved(b) - moved(a) : moved(a) - moved(b)));
}
