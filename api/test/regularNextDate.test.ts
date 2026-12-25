/** When the next bill is expected: the usual day nearest to one period after the last posting. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { regularChargesForCycle, resolveRegularCharges } from "../../core/spending/regularCharges.js";
import type { Transaction } from "../../core/types.js";

const NAMES = { bezeq: "בזק", water: "מי נתניה", nails: "PAYBOX" } as const;
type Id = keyof typeof NAMES;

function rows(id: Id, dates: string[], amount = id === "nails" ? 220 : 160): Transaction[] {
  return dates.map((date) => ({
    date, merchant_he: NAMES[id], merchant_en: NAMES[id], amount, charge_amount: amount,
    transaction_type_he: "רגילה", category_he: null, category_en: "Bills", notes: null, merchant_known: true,
  }));
}

function status(id: Id, past: string[], start: string, end: string, today = start, now: string[] = []) {
  const rules = resolveRegularCharges().filter((r) => r.id === id);
  const s = regularChargesForCycle(rules, rows(id, now), rows(id, past), start, end, today)[0];
  return [s.state, s.date, s.amount];
}
const MAR = ["2026-03-10", "2026-04-09"] as const;

test("late past the end of the month: February's bill on 1 March, the next is 28 March", () => {
  const past = ["2025-11-28", "2025-12-28", "2026-01-28", "2026-03-01"];
  assert.deepEqual(status("bezeq", past, ...MAR), ["due", "2026-03-28", 160]);
});

test("late over the year end", () => {
  const past = ["2025-10-28", "2025-11-28", "2026-01-02"];
  assert.deepEqual(status("bezeq", past, "2026-01-10", "2026-02-09"), ["due", "2026-01-28", 160]);
});

test("early, before the month begins: 27 February for a bill of 1 March, the next is 1 April", () => {
  const past = ["2025-12-01", "2026-01-01", "2026-02-01", "2026-02-27"];
  assert.deepEqual(status("bezeq", past, ...MAR), ["due", "2026-04-01", 160]);
});

test("early, every 2 months: 27 February for 1 March, the next is 1 May, not 1 April", () => {
  const past = ["2025-11-01", "2026-01-01", "2026-02-27"];
  assert.deepEqual(status("water", past, ...MAR), ["later", "2026-05-01", 160]);
  assert.deepEqual(status("water", past, "2026-04-10", "2026-05-09"), ["due", "2026-05-01", 160]);
});

test("late, every 2 months: 28 February's bill on 2 March, the next is 28 April", () => {
  const past = ["2025-10-28", "2025-12-28", "2026-03-02"];
  assert.deepEqual(status("water", past, ...MAR), ["later", "2026-04-28", 160]);
  assert.deepEqual(status("water", past, "2026-04-10", "2026-05-09"), ["due", "2026-04-28", 160]);
});

test("usual day 29-31: the last day of a short month, then back to the usual day", () => {
  const upTo = (last: string[]) => ["2025-10-31", "2025-12-31", ...last];
  assert.deepEqual(status("bezeq", upTo(["2026-01-31"]), "2026-02-10", "2026-03-09"), ["due", "2026-02-28", 160]);
  assert.deepEqual(status("bezeq", upTo(["2026-01-31", "2026-02-28"]), ...MAR), ["due", "2026-03-31", 160]);
  // February's came on 1 March.
  assert.deepEqual(status("bezeq", upTo(["2026-01-31", "2026-03-01"]), ...MAR), ["due", "2026-03-31", 160]);
  // Usual day 30, leap year.
  assert.deepEqual(status("bezeq", ["2027-11-30", "2027-12-30", "2028-01-30"], "2028-02-10", "2028-03-09"), ["due", "2028-02-29", 160]);
});

test("only one posting: the same day one period later", () => {
  assert.deepEqual(status("bezeq", ["2026-03-01"], ...MAR), ["due", "2026-04-01", 160]);
  assert.deepEqual(status("bezeq", ["2026-01-31"], "2026-02-10", "2026-03-09"), ["due", "2026-02-28", 160]);
  assert.deepEqual(status("water", ["2026-01-20"], ...MAR), ["due", "2026-03-20", 160]);
});

test("a few days early or late inside the month changes nothing", () => {
  assert.deepEqual(status("bezeq", ["2025-12-20", "2026-01-20", "2026-02-24"], ...MAR), ["due", "2026-03-20", 160]);
  assert.deepEqual(status("bezeq", ["2025-12-20", "2026-01-20", "2026-02-16"], ...MAR), ["due", "2026-03-20", 160]);
});

test("irregular bills have no date: held every cycle until they come", () => {
  assert.deepEqual(status("nails", ["2026-01-28", "2026-03-01"], ...MAR), ["due", null, 220]);
});

test("already posted in the cycle: nothing more is held, late or early", () => {
  const FEB = ["2026-02-10", "2026-03-09"] as const;
  assert.deepEqual(status("bezeq", ["2025-12-28", "2026-01-28"], ...FEB, "2026-03-02", ["2026-03-01"]), ["posted", "2026-03-01", 160]);
  assert.deepEqual(status("bezeq", ["2026-01-01", "2026-02-01"], ...FEB, "2026-03-02", ["2026-02-27"]), ["posted", "2026-02-27", 160]);
  assert.deepEqual(status("bezeq", ["2026-01-28", "2026-03-01"], ...MAR, "2026-03-29", ["2026-03-28"]), ["posted", "2026-03-28", 160]);
});

test("after a late posting the 14-day release still applies to the next one", () => {
  const past = ["2025-12-14", "2026-01-14", "2026-02-20"];
  assert.deepEqual(status("bezeq", past, ...MAR, "2026-03-28"), ["due", "2026-03-14", 160]);
  assert.deepEqual(status("bezeq", past, ...MAR, "2026-03-29"), ["missed", "2026-03-14", 160]);
});
