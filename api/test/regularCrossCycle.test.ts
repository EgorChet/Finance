import assert from "node:assert/strict";
import { test } from "node:test";
import { regularChargesForCycle, resolveRegularCharges } from "../../core/spending/regularCharges.js";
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

const vaad = resolveRegularCharges().filter((r) => r.id === "vaad");

test("vaad due late in a cycle stays set aside until the cycle ends", () => {
  // Last posted 3 Nov → expected ≈ 3 Dec; still in the 10 Nov – 9 Dec cycle on 9 Dec.
  const history = [tx("2026-09-03", "ועד הבית", 454), tx("2026-10-03", "ועד הבית", 454), tx("2026-11-03", "ועד הבית", 454)];
  const st = regularChargesForCycle(vaad, [], history, "2026-11-10", "2026-12-09", "2026-12-09")[0];
  assert.equal(st.state, "due");
  assert.equal(st.date, "2026-12-03");
  assert.equal(st.late, true);
  assert.equal(st.amount, 454);
});

test("a bill that missed its cycle is not carried into the next cycle's set-aside", () => {
  // Same history: Dec charge never posted. New cycle 10 Dec – 9 Jan must NOT hold Dec's ₪454
  // from December's budget — only the next occurrence (≈ 3 Jan).
  const history = [tx("2026-09-03", "ועד הבית", 454), tx("2026-10-03", "ועד הבית", 454), tx("2026-11-03", "ועד הבית", 454)];
  const st = regularChargesForCycle(vaad, [], history, "2026-12-10", "2027-01-09", "2026-12-10")[0];
  assert.equal(st.state, "due");
  assert.equal(st.date, "2027-01-03");
  assert.equal(st.late, false);
  assert.equal(st.amount, 454);
});

test("every regular bill rolls forward the same way (Bezeq example)", () => {
  const bezeq = resolveRegularCharges().filter((r) => r.id === "bezeq");
  const history = [tx("2026-09-20", "בזק", 160), tx("2026-10-20", "בזק", 160)];
  // Expected ≈ 20 Nov in the Nov cycle.
  const nov = regularChargesForCycle(bezeq, [], history, "2026-11-10", "2026-12-09", "2026-11-20")[0];
  assert.equal(nov.state, "due");
  assert.equal(nov.date, "2026-11-20");
  // Never posted → Dec cycle holds the next one (≈ 20 Dec), not Nov's leftover.
  const dec = regularChargesForCycle(bezeq, [], history, "2026-12-10", "2027-01-09", "2026-12-10")[0];
  assert.equal(dec.state, "due");
  assert.equal(dec.date, "2026-12-20");
  assert.equal(dec.late, false);
});
