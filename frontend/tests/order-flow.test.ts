import assert from "node:assert/strict";
import test from "node:test";
import { ago, greeting, newSince, openLabel, quickStep, stepIndex, stepsFor, timeLeft } from "../src/lib/orderFlow.ts";

const now = Date.parse("2026-12-31T10:00:00Z"), before = (minutes: number) => new Date(now - minutes * 60000).toISOString();
test("pickup orders skip the road", () => {
  assert.equal(stepsFor({ method: "pickup" }).length, 5);
  assert.equal(stepIndex({ method: "pickup", status: "completed" }), 4);
  assert.equal(stepIndex({ method: "delivery", status: "dispatched" }), 4);
  assert.equal(stepIndex({ method: "delivery", status: "cancelled", display_status: "rejected" }), -1);
});
test("only simple steps are one tap", () => {
  assert.equal(quickStep("placed")?.action, "confirm");
  assert.equal(quickStep("ready"), null);
  assert.equal(openLabel({ method: "delivery", status: "ready" }), "Choose delivery person");
  assert.equal(openLabel({ method: "delivery", status: "ready", assigned_delivery_user_id: 4 }), "Send out");
  assert.equal(openLabel({ method: "pickup", status: "ready" }), "Hand over");
});
test("times read naturally", () => {
  assert.deepEqual([0, 5, 130, 1500, 4000].map((m) => ago(before(m), now)), ["just now", "5 min ago", "2 h ago", "yesterday", "2 days ago"]);
  assert.deepEqual(timeLeft(before(-75), now), { text: "1 h 15 min left", soon: false });
  assert.deepEqual(timeLeft(before(-9), now), { text: "9 min left", soon: true });
  assert.equal(timeLeft(before(1), now)?.text, "Time is up");
  assert.equal(timeLeft(null), null);
});
test("only orders that arrive later ring the bell", () => {
  assert.deepEqual(newSince(null, [7, 9]), { last: 9, fresh: [] });
  assert.deepEqual(newSince(9, [12, 7, 10]), { last: 12, fresh: [12, 10] });
  assert.deepEqual(newSince(9, []), { last: 9, fresh: [] });
  assert.deepEqual(newSince(newSince(null, []).last, [1]).fresh, [1]);
});
test("greeting follows the clock", () => assert.deepEqual([2, 8, 13, 18, 22].map(greeting), ["Good night", "Good morning", "Good afternoon", "Good evening", "Good night"]));
