import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeInvestments } from "../src/services/investment.js";

test("a positive amount sets one holding and leaves the other alone", () => {
  assert.deepEqual(mergeInvestments({ kaspa_usd: 1000, fxcn_usd: 2000 }, { kaspa_usd: 1500 }), { kaspa_usd: 1500, fxcn_usd: 2000 });
});

test("amounts are rounded to cents", () => {
  assert.equal(mergeInvestments({}, { fxcn_usd: 1234.5678 }).fxcn_usd, 1234.57);
});

test("null clears a holding", () => {
  assert.deepEqual(mergeInvestments({ kaspa_usd: 1, fxcn_usd: 2 }, { fxcn_usd: null }), { kaspa_usd: 1 });
});

test("junk is ignored: zero, negative, text, unknown keys, a non-object body", () => {
  const start = { kaspa_usd: 5, fxcn_usd: 6 };
  assert.deepEqual(mergeInvestments(start, { kaspa_usd: 0, fxcn_usd: -3 }), start);
  assert.deepEqual(mergeInvestments(start, { kaspa_usd: "1500", other: 9 }), start);
  assert.deepEqual(mergeInvestments(start, "nope"), start);
  assert.deepEqual(mergeInvestments(start, undefined), start);
});
