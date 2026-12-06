import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRegularChargeOverrides } from "../src/services/regularCharges.js";
import { regularChargesForCycle, resolveRegularCharges, customRuleKey, type RegularChargeOverrides } from "../../core/spending/regularCharges.js";
import type { Transaction } from "../../core/types.js";

const tx = (merchant_he: string, date: string, amount: number): Transaction =>
  ({ date, merchant_he, merchant_en: "", amount, charge_amount: amount, transaction_type_he: "רגילה", notes: null, category_en: "Pets" }) as unknown as Transaction;

const MERCHANT = "Groomer Test";
const key = customRuleKey(MERCHANT);
const overrides = (extra: object = {}): RegularChargeOverrides => ({
  [key]: { custom: { name: "Groomer", merchant: MERCHANT, irregular: true }, amount: 250, ...extra },
});
const status = (o: RegularChargeOverrides, txs: Transaction[], cycleStart = "2026-12-10", today = "2026-12-20") =>
  regularChargesForCycle(resolveRegularCharges(o), txs.filter((t) => t.date >= cycleStart), txs, cycleStart, "2027-01-09", today).find((s) => s.id === key)!;

test("a bill made regular by hand is set aside every cycle until it comes, at the amount you gave", () => {
  const s = status(overrides(), [tx(MERCHANT, "2026-10-05", 250)]);
  assert.equal(s.state, "due");
  assert.equal(s.amount, 250);
  // two months without it: still set aside (no automatic release)
  assert.equal(status(overrides(), [tx(MERCHANT, "2026-08-05", 250)]).state, "due");
});

test("when it comes in the cycle it is charged and nothing more is set aside", () => {
  const s = status(overrides(), [tx(MERCHANT, "2026-12-15", 230)]);
  assert.equal(s.state, "posted");
  assert.equal(s.amount, 230);
});

test("skipping releases this cycle only", () => {
  const o = overrides({ skipCycle: "2026-12-10" });
  assert.equal(status(o, []).state, "skipped");
  assert.equal(status(o, [], "2027-01-10", "2027-01-20").state, "due"); // the next cycle is back to normal
});

test("a skipped bill that comes anyway is charged", () => {
  const o = overrides({ skipCycle: "2026-12-10" });
  assert.equal(status(o, [tx(MERCHANT, "2026-12-18", 250)]).state, "posted");
});

test("skip works for the built-in bills too", () => {
  const o: RegularChargeOverrides = { nails: { skipCycle: "2026-12-10" } };
  const [s] = regularChargesForCycle(resolveRegularCharges(o).filter((r) => r.id === "nails"), [], [], "2026-12-10", "2027-01-09", "2026-12-20");
  assert.equal(s!.state, "skipped");
});

test("the API keeps irregular and a valid skip date, and drops junk", () => {
  const out = normalizeRegularChargeOverrides({
    [key]: { custom: { name: "Groomer", merchant: MERCHANT, irregular: true }, amount: 250, skipCycle: "2026-12-10" },
    nails: { skipCycle: "2026-12-10" },
    hot: { skipCycle: "soon" },
  });
  assert.deepEqual(out[key], { custom: { name: "Groomer", merchant: MERCHANT, irregular: true }, amount: 250, skipCycle: "2026-12-10" });
  assert.deepEqual(out.nails, { skipCycle: "2026-12-10" });
  assert.equal(out.hot, undefined);
});
