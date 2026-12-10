import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRegularChargeOverrides } from "../src/services/regularCharges.js";
import { regularChargesForCycle, resolveRegularCharges, type RegularChargeOverrides } from "../../core/spending/regularCharges.js";
import type { Transaction } from "../../core/types.js";

function tx(date: string, merchant: string, amount: number): Transaction {
  return {
    date,
    merchant_he: merchant,
    merchant_en: merchant,
    amount,
    charge_amount: amount,
    transaction_type_he: "רגילה",
    category_he: null,
    category_en: "Housing",
    notes: null,
    merchant_known: true,
  };
}

const history = [tx("2026-10-03", "ועד הבית", 454), tx("2026-11-03", "ועד הבית", 454)];

test("duplicate this cycle sets aside 2× until both charges post", () => {
  const o: RegularChargeOverrides = { vaad: { dupCycle: "2026-12-10" } };
  const rules = resolveRegularCharges(o).filter((r) => r.id === "vaad");
  const none = regularChargesForCycle(rules, [], history, "2026-12-10", "2027-01-09", "2026-12-10")[0];
  assert.equal(none.state, "due");
  assert.equal(none.amount, 908);
  assert.equal(none.basis, "two this cycle");

  const one = regularChargesForCycle(rules, [tx("2026-12-12", "ועד הבית", 454)], history, "2026-12-10", "2027-01-09", "2026-12-12")[0];
  assert.equal(one.state, "due");
  assert.equal(one.amount, 454);
  assert.equal(one.basis, "second charge this cycle");

  const both = regularChargesForCycle(
    rules,
    [tx("2026-12-12", "ועד הבית", 454), tx("2026-12-20", "ועד הבית", 454)],
    history,
    "2026-12-10",
    "2027-01-09",
    "2026-12-20",
  )[0];
  assert.equal(both.state, "posted");
  assert.equal(both.amount, 908);
});

test("an old dupCycle does nothing in a later cycle", () => {
  const o: RegularChargeOverrides = { vaad: { dupCycle: "2026-11-10" } };
  const rules = resolveRegularCharges(o).filter((r) => r.id === "vaad");
  const st = regularChargesForCycle(rules, [], history, "2026-12-10", "2027-01-09", "2026-12-10")[0];
  assert.equal(st.state, "due");
  assert.equal(st.amount, 454);
});

test("API keeps a valid dupCycle and drops junk", () => {
  const out = normalizeRegularChargeOverrides({
    vaad: { dupCycle: "2026-12-10" },
    bezeq: { dupCycle: "soon" },
  });
  assert.deepEqual(out.vaad, { dupCycle: "2026-12-10" });
  assert.equal(out.bezeq, undefined);
});
