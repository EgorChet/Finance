import assert from "node:assert/strict";
import { test } from "node:test";
import {
  detectCurrency,
  refinePendingExplicitCurrency,
  resolveChargeIls,
} from "../src/utils/fx.js";

test("Wizz Malta Eur is detected as EUR", () => {
  assert.equal(detectCurrency("Wizz Air Malta Eur - Valletta MT", 299.96, null), "EUR");
  assert.equal(detectCurrency("WIZZ AIR MALTA EUR - VALLETTA MT", 299.32, null), "EUR");
});

test("Agoda Berlin DE is detected as EUR", () => {
  assert.equal(detectCurrency("agoda.com Berlin DE", 400.32, null), "EUR");
});

test("Malta country suffix is EUR", () => {
  assert.equal(detectCurrency("Some Cafe Valletta MT", 12.5, null), "EUR");
});

test("ILS pending bucket does not override Agoda DE", () => {
  assert.equal(refinePendingExplicitCurrency("agoda.com Berlin DE", 400.32, "ILS"), null);
});

test("ILS pending bucket still wins for CURSOR", () => {
  assert.equal(
    refinePendingExplicitCurrency("CURSOR, AI POWERED IDE +18314259504 US", 192.91, "ILS"),
    "ILS",
  );
});

test("pending Wizz keeps EUR as original currency", () => {
  const resolved = resolveChargeIls(
    299.96,
    null,
    "Wizz Air Malta Eur - Valletta MT",
    "עסקה בקליטה",
    "2026-12-01",
  );
  assert.equal(resolved.originalCurrency, "EUR");
  assert.equal(resolved.estimated, true);
});

test("pending Agoda with ILS bucket still resolves as EUR", () => {
  const resolved = resolveChargeIls(
    400.32,
    null,
    "agoda.com Berlin DE",
    "עסקה בקליטה",
    "2026-12-01",
    "ILS",
  );
  assert.equal(resolved.originalCurrency, "EUR");
  assert.equal(resolved.estimated, true);
});
