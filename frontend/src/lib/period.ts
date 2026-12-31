/** Calendar dates as YYYY-MM-DD text, so a computer's time zone can never shift a day. */
export type Range = { start: string; end: string };
export type Preset = "today" | "yesterday" | "last7" | "last30" | "month" | "lastMonth";
export type Period = { preset: Preset } | Range;
export const MAX_DAYS = 366;

const at = (day: string) => new Date(day + "T00:00:00Z");
const text = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => text(new Date(at(day).getTime() + days * 86400000));
export const dayCount = (r: Range) => Math.round((at(r.end).getTime() - at(r.start).getTime()) / 86400000) + 1;
/** Moves by months; the 31st becomes the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const d = at(day), first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return text(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last))));
}
export const monthStart = (day: string) => day.slice(0, 8) + "01";
export const monthEnd = (day: string) => addDays(addMonths(monthStart(day), 1), -1);

export const presets: { id: Preset; name: string }[] = [
  { id: "today", name: "Today" }, { id: "yesterday", name: "Yesterday" }, { id: "last7", name: "Last 7 days" },
  { id: "last30", name: "Last 30 days" }, { id: "month", name: "This month" }, { id: "lastMonth", name: "Last month" },
];

export function rangeOf(period: Period, today: string): Range {
  if (!("preset" in period)) return { start: period.start, end: period.end };
  switch (period.preset) {
    case "today": return { start: today, end: today };
    case "yesterday": return { start: addDays(today, -1), end: addDays(today, -1) };
    case "last7": return { start: addDays(today, -6), end: today };
    case "last30": return { start: addDays(today, -29), end: today };
    case "month": return { start: monthStart(today), end: today };
    case "lastMonth": { const end = addDays(monthStart(today), -1); return { start: monthStart(end), end }; }
  }
}

export const showDay = (day: string, options: Intl.DateTimeFormatOptions) => at(day).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });
/** "5 Dec 2026", "5 – 12 Dec 2026", "28 Nov – 4 Dec 2026" or "28 Dec 2025 – 3 Jan 2026". */
export function showRange({ start, end }: Range): string {
  const last = showDay(end, { day: "numeric", month: "short", year: "numeric" });
  if (start === end) return last;
  const first: Intl.DateTimeFormatOptions = start.slice(0, 7) === end.slice(0, 7) ? { day: "numeric" } : start.slice(0, 4) === end.slice(0, 4) ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" };
  return `${showDay(start, first)} – ${last}`;
}
export const periodName = (period: Period, today: string) => ("preset" in period ? presets.find((p) => p.id === period.preset)!.name : showRange(rangeOf(period, today)));

/** Weeks of a month, Sunday first; null where the day belongs to another month. */
export function monthWeeks(month: string): (string | null)[][] {
  const first = monthStart(month), days = Number(monthEnd(first).slice(8)), blank = at(first).getUTCDay();
  const cells = [...Array<null>(blank).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export type Bar = Range & { pos: number; online: number; total: number };
/** Up to 31 days stay daily; longer periods are added up by week, then by calendar month. */
export function groupTrend(trend: { day: string; pos: string | number; online: string | number }[]): { unit: "day" | "week" | "month"; bars: Bar[] } {
  const unit = trend.length <= 31 ? "day" : trend.length <= 182 ? "week" : "month";
  const bars = new Map<string, Bar>();
  trend.forEach((t, i) => {
    const key = unit === "day" ? t.day : unit === "week" ? String(Math.floor(i / 7)) : t.day.slice(0, 7);
    const bar = bars.get(key) || { start: t.day, end: t.day, pos: 0, online: 0, total: 0 };
    bar.end = t.day; bar.pos += Number(t.pos); bar.online += Number(t.online); bar.total = bar.pos + bar.online;
    bars.set(key, bar);
  });
  return { unit, bars: [...bars.values()] };
}
