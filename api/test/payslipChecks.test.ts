import assert from "node:assert/strict";
import { test } from "node:test";
import { checkVacation } from "../../core/salary/payslipChecks.js";
import type { Payslip } from "../../core/salary/payslip.js";

/** One payslip with only the vacation balance filled in (the checks read nothing else here). */
function slip(year: number, month: number, previous: number, added: number, used = 0): Payslip {
  const id = `${year}-${String(month).padStart(2, "0")}`;
  return { id, year, month, payments: [], job: {}, leave: [{ kind: "vacation", previous, added, used, balance: previous + added - used }] } as unknown as Payslip;
}

// Jul −0.5, Aug +1, Sep opens 1.5 higher (made up), Oct −0.5, Nov opens 1.5 higher (made up)
const settled = [
  slip(2025, 6, 3, 1),
  slip(2025, 7, 4, -0.5),
  slip(2025, 8, 3.5, 1),
  slip(2025, 9, 6, 1),
  slip(2025, 10, 7, -0.5),
  slip(2025, 11, 8, 1),
];

test("a short accrual and the jump that makes it up cancel: nothing to ask about", () => {
  const r = checkVacation(settled);
  assert.equal(r.flagged, 0);
  assert.equal(r.jumpTotal, 0);
  const jul = r.rows.find((x) => x.month === 7)!;
  assert.equal(jul.flags[0]!.severity, "info");
  assert.equal(jul.flags[0]!.values.pairMonth, 9);
  const sep = r.rows.find((x) => x.month === 9)!;
  assert.equal(sep.flags[0]!.severity, "info");
  assert.equal(sep.flags[0]!.values.pairMonth, 7);
});

test("a jump with no short accrual behind it stays a warning", () => {
  const r = checkVacation([slip(2025, 6, 3, 1), slip(2025, 7, 6, 1)]);
  assert.equal(r.flagged, 1);
  assert.equal(r.jumpTotal, 2);
});

test("a short accrual that is never made up stays a warning", () => {
  const r = checkVacation([slip(2025, 5, 2, 1), slip(2025, 6, 3, 1), slip(2025, 7, 4, -0.5), slip(2025, 8, 3.5, 1)]);
  assert.equal(r.flagged, 1);
});

test("a jump of a different size does not cancel the shortfall", () => {
  const r = checkVacation([slip(2025, 5, 2, 1), slip(2025, 6, 3, 1), slip(2025, 7, 4, -0.5), slip(2025, 8, 4.5, 1)]);
  assert.ok(r.rows.some((x) => x.flags.some((f) => f.severity === "warn")));
});
