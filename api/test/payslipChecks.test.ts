import assert from "node:assert/strict";
import { test } from "node:test";
import { checkVacation } from "../../core/salary/payslipChecks.js";
import type { Payslip } from "../../core/salary/payslip.js";

/** One payslip with only the vacation balance filled in (the checks read nothing else here). */
function slip(year: number, month: number, previous: number | null, added: number | null, used = 0, balance: number | null = previous == null ? null : previous + (added ?? 0) - used): Payslip {
  const id = `${year}-${String(month).padStart(2, "0")}`;
  return { id, year, month, payments: used > 0 ? [{ description: "חופשה", kind: "vacation", quantity: used, rate: 100, taxableValue: null, amount: used * 100, benefit: false }] : [], job: {}, leave: [{ kind: "vacation", previous, added, used, balance }] } as unknown as Payslip;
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

test("a month with no accrual line at all counts as a shortfall, made up by a later +1 jump", () => {
  const r = checkVacation([
    slip(2024, 10, 2, 1),
    slip(2024, 11, 3, 2),
    slip(2024, 12, 5, null, 1), // no accrual line, one day taken
    slip(2025, 1, 4, 1, 2),
    slip(2025, 2, 3, 1),
    slip(2025, 3, 4, 1, 0.5),
    slip(2025, 4, 5.5, 1, 4), // opens 1 above the 4.5 left in March
  ]);
  const dec = r.rows.find((x) => x.month === 12 && x.year === 2024)!;
  assert.equal(dec.flags[0]!.severity, "info");
  assert.equal(dec.flags[0]!.values.pairMonth, 4);
  assert.equal(r.flagged, 0);
  assert.equal(r.jumpTotal, 0);
});

test("a payslip without any vacation balance is not a missing accrual, and an unexplained +0.5 stays a warning", () => {
  const none = checkVacation([slip(2024, 7, null, null), slip(2024, 8, null, 1)]);
  assert.equal(none.flagged, 0);
  const r = checkVacation([slip(2025, 4, 5.5, 1, 4), slip(2025, 5, 3, 1)]);
  assert.equal(r.flagged, 1);
  assert.equal(r.jumpTotal, 0.5);
});

test("a jump equal to the days taken two months before is that deduction undone", () => {
  // Mar takes 0.5; Apr is clean; May opens 0.5 above April's end.
  const r = checkVacation([slip(2025, 2, 3, 1), slip(2025, 3, 4, 1, 0.5), slip(2025, 4, 4.5, 1), slip(2025, 5, 6, 1)]);
  const may = r.rows.find((x) => x.month === 5)!;
  assert.equal(may.flags[0]!.severity, "info");
  assert.equal(may.flags[0]!.values.reversal, 1);
  assert.equal(may.flags[0]!.values.pairMonth, 3);
  assert.equal(r.flagged, 0);
  assert.equal(r.jumpTotal, 0);
});

test("a jump of a different size than the days taken stays a warning", () => {
  const r = checkVacation([slip(2025, 2, 3, 1), slip(2025, 3, 4, 1, 1), slip(2025, 4, 4, 1), slip(2025, 5, 5.5, 1)]);
  assert.equal(r.flagged, 1);
  assert.equal(r.jumpTotal, 0.5);
});

test("one deduction can be undone only once", () => {
  const r = checkVacation([slip(2025, 3, 4, 1, 0.5), slip(2025, 4, 4.5, 1), slip(2025, 5, 6, 1), slip(2025, 6, 7.5, 1)]);
  assert.equal(r.flagged, 1);
});

test("added + made up, minus taken, minus given back, adds up to the balance", () => {
  const r = checkVacation(settled);
  assert.equal(r.madeUpTotal, 3);
  assert.equal(r.reversedTotal, 0);
  assert.equal((r.opening ?? 0) + r.addedTotal + r.madeUpTotal - r.usedTotal, r.closing);
  const back = checkVacation([slip(2025, 2, 3, 1), slip(2025, 3, 4, 1, 0.5), slip(2025, 4, 4.5, 1), slip(2025, 5, 6, 1)]);
  assert.equal(back.reversedTotal, 0.5);
  assert.equal((back.opening ?? 0) + back.addedTotal + back.madeUpTotal - (back.usedTotal - back.reversedTotal), back.closing);
});
