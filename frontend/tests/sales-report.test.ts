import test from "node:test";
import assert from "node:assert/strict";
import { changeOf, compareWith, linesOf, ranked, spanOf, stepDay, titleOf, uneven, unitsFor, varianceOf, weekStart, type Figures, type Row, type Versus, type View } from "../src/lib/salesReport.ts";
import { addDays, dayCount, type Range } from "../src/lib/period.ts";

const today = "2026-12-16", none = { start: "", end: "" };
const against = (view: View, versus: Versus, day: string, custom: Range = none, pick: Range | null = null) => { const r = compareWith(view, versus, spanOf(view, day, custom, today), pick, today); return r && `${r.start} ${r.end}`; };
const zero = { net: 0, pos: 0, online: 0, returns: 0, exchanged: 0, offers: 0, rewards: 0, delivery: 0, bills: 0, orders: 0 };
const figures = (start: string, count: number, net = "10.10"): Figures => ({ total: { ...zero, average: 0, customers: 0 }, days: Array.from({ length: count }, (_, i) => ({ ...zero, net, bills: 1, day: addDays(start, i) })), hours: Array.from({ length: 24 }, (_, hour) => ({ ...zero, hour, net: hour === 7 ? 5 : 0, bills: hour === 7 ? 1 : 0 })) });

test("a running week or month stops at today and is compared with equally many days", () => {
  assert.equal(weekStart(today), "2026-12-13");
  assert.deepEqual(spanOf("week", today, none, today), { start: "2026-12-13", end: today });
  assert.equal(against("week", "before", today), "2026-12-06 2026-12-09");
  assert.equal(against("month", "before", today), "2026-11-01 2026-11-16");
  assert.equal(against("month", "year", today), "2025-12-01 2025-12-16");
  assert.equal(against("day", "week", today), "2026-12-09 2026-12-09");
  assert.equal(titleOf("week", spanOf("week", today, none, today), today), "This week");
});
test("whole months meet whole months, whatever their length", () => {
  assert.equal(against("month", "before", "2026-03-10"), "2026-02-01 2026-02-28");
  assert.equal(against("month", "before", "2026-02-10"), "2026-01-01 2026-01-31");
  assert.equal(against("week", "year", "2026-12-08"), "2025-12-07 2025-12-13");
  assert.equal(against("custom", "before", "", { start: "2026-12-01", end: "2026-12-10" }), "2026-11-21 2026-11-30");
  assert.equal(against("custom", "year", "", { start: "2024-02-29", end: "2024-02-29" }), "2023-02-28 2023-02-28");
  assert.equal(against("custom", "none", ""), null);
  assert.equal(stepDay("month", "2026-03-31", -1), "2026-02-01");
});
test("one tapped day picks a whole day, week or month to compare with", () => {
  const tap = (day: string) => ({ start: day, end: day });
  assert.equal(against("month", "pick", "2026-11-05", none, tap("2026-10-02")), "2026-10-01 2026-10-31");
  assert.equal(against("month", "pick", today, none, tap("2026-10-02")), "2026-10-01 2026-10-16");
  assert.equal(against("month", "pick", "2026-11-05", none, tap(today)), `2026-12-01 ${today}`);
  assert.equal(against("week", "pick", "2026-12-08", none, tap("2026-11-04")), "2026-11-01 2026-11-07");
  assert.equal(against("week", "pick", today, none, tap("2026-11-04")), "2026-11-01 2026-11-04");
  assert.equal(against("day", "pick", today, none, tap("2026-10-02")), "2026-10-02 2026-10-02");
  assert.equal(against("month", "pick", today), "2026-11-01 2026-11-16");
  const dates = { start: "2026-12-01", end: "2026-12-10" };
  assert.equal(against("custom", "pick", "", dates, { start: "2026-10-01", end: "2026-10-03" }), "2026-10-01 2026-10-03");
  assert.equal(uneven(dates, { start: "2026-10-01", end: "2026-10-03" }), true);
  assert.equal(uneven({ start: "2026-03-01", end: "2026-03-31" }, { start: "2026-02-01", end: "2026-02-28" }), false);
});
test("lines keep every rupee and match days by their place", () => {
  const span = { start: "2026-02-01", end: "2026-02-28" }, now = figures(span.start, 28), before = figures("2026-01-01", 31);
  assert.deepEqual(unitsFor(span), ["day", "week"]);
  for (const unit of ["day", "week", "month"] as const) {
    const { lines, rest } = linesOf({ now, before }, unit);
    assert.equal(Math.round(lines.reduce((s, l) => s + Number(l.net), 0) * 100), 28280);
    assert.equal(lines.reduce((s, l) => s + (l.before?.bills || 0), 0) + rest!.totals.bills, 31);
    assert.deepEqual(rest!.range, { start: "2026-01-29", end: "2026-01-31" });
  }
  const part = linesOf({ now: figures("2026-12-15", 6), before: figures("2026-12-09", 6) }, "week").lines;
  assert.deepEqual(part.map((l) => [dayCount(l), l.before?.bills]), [[5, 5], [1, 1]]);
  const hours = linesOf({ now, before: null }, "hour").lines;
  assert.deepEqual([hours[0].name, hours.at(-1)!.name, hours[0].before], ["7 am – 8 am", "8 pm – 9 pm", null]);
});
test("the comparison graph knows how far each day is ahead or behind", () => {
  const now = figures("2026-12-01", 4), before = figures("2026-11-01", 3);
  [30.3, 10, 5, 80].forEach((net, i) => { now.days[i].net = net; }); [10.1, 10, 25].forEach((net, i) => { before.days[i].net = net; });
  assert.deepEqual(varianceOf(linesOf({ now, before }, "day").lines, "net"), { gaps: [20.2, 0, -20, null], matched: 3, ahead: 1, behind: 1, rise: 0, fall: 2 });
  assert.equal(varianceOf(linesOf({ now, before }, "day").lines, "online").rise, null);
});
test("changes read plainly", () => {
  assert.deepEqual(["120", "100", "50", "0"].map((n) => changeOf(n, "100")?.text), ["20% more", "Same", "50% less", "100% less"]);
  assert.equal(changeOf(5, 0)?.text, "New");
  assert.equal(changeOf(0, 0), null);
  assert.equal(changeOf(5, null), null);
});
test("rises and falls are ranked in rupees", () => {
  const row = (id: number, total: number, before_total: number): Row => ({ id, name: String(id), count: total ? 1 : 0, total, before_count: 0, before_total });
  const rows = [row(1, 100, 90), row(2, 50, 0), row(3, 0, 70), row(4, 20, 25)];
  assert.deepEqual((["top", "up", "down"] as const).map((o) => ranked(rows, o).map((r) => r.id)), [[1, 2, 4], [2, 1], [3, 4]]);
});
