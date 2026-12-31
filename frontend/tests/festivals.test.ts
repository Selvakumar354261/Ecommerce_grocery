import test from "node:test";
import assert from "node:assert/strict";
import { festivals, greetingLines, problem, showsOn, startingPoint, stateOf, stateText, usualDates } from "../src/lib/festivals.ts";

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

test("the white greeting is readable on every sky", () => {
  for (const f of festivals) for (const hex of f.scene.sky.slice(0, 2)) assert.ok(1.05 / (light(hex) + 0.05) >= 4.5, `${f.id} ${hex}`);
});

test("decorations stay away from checkout and staff pages", () => {
  for (const where of ["home", "browse", "shop"] as const) for (const path of ["/checkout", "/workspace/pos", "/workspace", "/portal/login"]) assert.equal(showsOn(where, path, ""), false);
  const pages = [["/", ""], ["/login", ""], ["/orders", ""], ["/", "?q=rice"], ["/product/4", ""]];
  assert.deepEqual(pages.map(([p, s]) => showsOn("home", p, s)), [true, false, false, false, false]);
  assert.deepEqual(pages.map(([p, s]) => showsOn("browse", p, s)), [true, true, true, false, false]);
  assert.deepEqual(pages.map(([p, s]) => showsOn("shop", p, s)), [true, true, true, true, true]);
});

test("a greeting splits into lines at the dot", () => {
  assert.deepEqual(greetingLines("Merry Christmas! · வாழ்த்துகள்"), ["Merry Christmas!", "வாழ்த்துகள்"]);
  assert.deepEqual(greetingLines("  "), []);
});

test("yearly dates roll over and cross the new year", () => {
  assert.deepEqual(usualDates("pongal", "2026-12-27"), { start: "2027-01-14", end: "2027-01-17" });
  assert.deepEqual(usualDates("pongal", "2027-01-17"), { start: "2027-01-14", end: "2027-01-17" });
  assert.deepEqual(usualDates("new-year", "2027-01-01"), { start: "2026-12-31", end: "2027-01-01" });
  assert.deepEqual(usualDates("national", "2027-02-01"), { start: "2027-08-15", end: "2027-08-15" });
  assert.equal(usualDates("diwali", "2027-02-01"), null);
});

test("the card says what the shop does today", () => {
  const s = { ...startingPoint("christmas", "2026-12-01"), enabled: true };
  assert.deepEqual(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"].map((d) => stateOf(s, d)), ["soon", "on", "on", "over"]);
  assert.equal(stateText(s, "2026-12-01"), "Starts 24 Dec 2026");
  assert.equal(stateOf({ ...s, enabled: false }, "2026-12-24"), "off");
  assert.equal(stateOf(undefined, "2026-12-24"), "off");
});

test("every starting point can be saved, and wrong entries are explained", () => {
  for (const f of festivals) {
    const s = startingPoint(f.id, "2026-12-27");
    assert.equal(problem(s, "2026-12-27"), undefined);
    assert.ok(s.greeting.length <= 120);
  }
  const s = { ...startingPoint("diwali", "2026-12-27"), enabled: true };
  assert.match(problem(s, "2026-12-27")!, /before turning it on/);
  assert.match(problem({ ...s, start: "2026-12-20", end: "2026-12-21" }, "2026-12-27")!, /over/);
  assert.match(problem({ ...s, start: "2027-01-01", end: "2027-03-02" }, "2026-12-27")!, /60 days/);
  assert.equal(problem({ ...s, start: "2027-01-01", end: "2027-03-01" }, "2026-12-27"), undefined);
});
