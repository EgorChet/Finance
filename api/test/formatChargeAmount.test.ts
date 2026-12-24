import assert from "node:assert/strict";
import { test } from "node:test";
import { chargeAmountParts, formatChargeAmount, formatIls } from "../../core/utils/format.js";

test("whole shekels drop .00; agorot stay", () => {
  assert.equal(formatIls(59), "₪59");
  assert.equal(formatIls(59.0), "₪59");
  assert.equal(formatIls(59.01), "₪59.01");
  assert.equal(formatIls(1064.5), "₪1,064.50");
});

test("settled whole ILS charge has no .00", () => {
  assert.equal(
    formatChargeAmount({
      amount: 59,
      charge_amount: 59,
      original_currency: "ILS",
      charge_estimated: false,
    }),
    "₪59",
  );
});

test("estimated foreign charge: FX primary, whole shekels as reference", () => {
  const tx = {
    amount: 299.96,
    charge_amount: 1064.5,
    original_currency: "EUR",
    charge_estimated: true,
  };
  assert.deepEqual(chargeAmountParts(tx), {
    primary: "€299.96",
    secondary: "~₪1,065",
    text: "€299.96 (~₪1,065)",
  });
  assert.equal(formatChargeAmount(tx), "€299.96 (~₪1,065)");
});

test("estimated Agoda-style amount drops agorot on the shekel reference", () => {
  const s = formatChargeAmount({
    amount: 400.32,
    charge_amount: 1420.66,
    original_currency: "EUR",
    charge_estimated: true,
  });
  assert.equal(s, "€400.32 (~₪1,421)");
});

test("settled bank charge: ILS primary, foreign as reference", () => {
  const tx = {
    amount: 299.96,
    charge_amount: 1064.5,
    original_currency: "EUR",
    charge_estimated: false,
  };
  assert.deepEqual(chargeAmountParts(tx), {
    primary: "₪1,064.50",
    secondary: "€299.96",
    text: "₪1,064.50 (€299.96)",
  });
  assert.equal(formatChargeAmount(tx), "₪1,064.50 (€299.96)");
});

test("settled BGN refund keeps minus on shekels", () => {
  const s = formatChargeAmount({
    amount: 2033.3,
    charge_amount: -4045.13,
    original_currency: "BGN",
    charge_estimated: false,
  });
  assert.equal(s, "−₪4,045.13 (2,033.30 BGN)");
});

test("pending shekel charge keeps agorot", () => {
  const s = formatChargeAmount({
    amount: 433.99,
    charge_amount: 433.99,
    original_currency: "ILS",
    charge_estimated: true,
  });
  assert.equal(s, "~₪433.99");
});

test("pending shekel charge and its refund show the same amount", () => {
  const charge = formatChargeAmount({
    amount: 69.9,
    charge_amount: 69.9,
    original_currency: "ILS",
    charge_estimated: true,
  });
  const refund = formatChargeAmount({
    amount: -69.9,
    charge_amount: -69.9,
    original_currency: "ILS",
    charge_estimated: true,
  });
  assert.equal(charge, "~₪69.90");
  assert.equal(refund, "−₪69.90");
});

test("pending shekel charge and its refund cancel out in spending totals", async () => {
  const { everydaySpendingSettlement } = await import("../../core/household/householdBudget.js");
  const base = { date: "2026-01-05", merchant_he: "Pharmacy", original_currency: "ILS" };
  const txs = [
    { ...base, amount: 69.9, charge_amount: 69.9, charge_estimated: true },
    { ...base, amount: -69.9, charge_amount: -69.9, charge_estimated: true, transaction_type_he: "זיכוי" },
  ];
  const s = everydaySpendingSettlement(txs as never);
  assert.equal(s.total, 0);
});
