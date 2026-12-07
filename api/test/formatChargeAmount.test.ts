import assert from "node:assert/strict";
import { test } from "node:test";
import { formatChargeAmount } from "../../core/utils/format.js";

test("estimated foreign charge shows whole shekels, keeps euro cents", () => {
  const s = formatChargeAmount({
    amount: 299.96,
    charge_amount: 1064.5,
    original_currency: "EUR",
    charge_estimated: true,
  });
  assert.equal(s, "~₪1,065 (€299.96)");
});

test("estimated Agoda-style amount drops agorot", () => {
  const s = formatChargeAmount({
    amount: 400.32,
    charge_amount: 1420.66,
    original_currency: "EUR",
    charge_estimated: true,
  });
  assert.equal(s, "~₪1,421 (€400.32)");
});

test("settled bank charge keeps agorot", () => {
  const s = formatChargeAmount({
    amount: 299.96,
    charge_amount: 1064.5,
    original_currency: "EUR",
    charge_estimated: false,
  });
  assert.equal(s, "₪1,064.50 (€299.96)");
});

test("estimated local ILS pending is whole shekels", () => {
  const s = formatChargeAmount({
    amount: 433.99,
    charge_amount: 433.99,
    original_currency: "ILS",
    charge_estimated: true,
  });
  assert.equal(s, "~₪434");
});
