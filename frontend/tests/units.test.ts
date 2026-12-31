import assert from "node:assert/strict";
import test from "node:test";
import { ideasLeft, unitProblem } from "../src/lib/units.ts";

const units = [{ symbol: "bag", name: "Bag" }, { symbol: "bot", name: "Bottle" }];
test("a new unit needs both names and no double", () => {
  assert.equal(unitProblem("tray", "Egg tray", units), "");
  assert.equal(unitProblem("தட்டு", "Tray", units), "");
  assert.match(unitProblem("12", "Twelve", units), /letters/);
  assert.match(unitProblem("tray", " ", units), /full name/);
  assert.match(unitProblem("BAG", "Sack", units), /Bag \(bag\) is already/);
  assert.match(unitProblem("bottle", "Glass", units), /already/);
  assert.match(unitProblem("x".repeat(21), "Long", units), /20/);
});
test("ideas already in the list are not suggested", () => {
  const left = ideasLeft([...units, { symbol: "Tray", name: "Egg tray" }]).map((i) => i.symbol);
  assert.ok(!left.includes("tray") && left.includes("dozen"));
});
