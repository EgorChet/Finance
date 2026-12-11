import test from "node:test";
import assert from "node:assert/strict";
import { parseCoingeckoChart, parseKlines } from "../src/services/kaspaPrice.js";
import { savingsByMonth, savingsFromPayslips, type Payslip } from "../../core/salary/payslip.js";

test("klines → [time, close], oldest first, broken rows dropped", () => {
  const rows = [
    [2000, "1", "2", "0.5", "0.12", "10"],
    [1000, "1", "2", "0.5", "0.10", "10"],
    [3000, "1", "2", "0.5", "x", "10"],
    "junk",
  ];
  assert.deepEqual(parseKlines(rows), [[1000, 0.1], [2000, 0.12]]);
  assert.deepEqual(parseKlines({}), []);
});

function slip(year: number, month: number, pension: number, employer: number): Payslip {
  return {
    id: `${year}-${String(month).padStart(2, "0")}`,
    year,
    month,
    deductions: [{ kind: "pension", amount: pension }],
    deposits: { pensionEmployer: employer, severance: 10 },
  } as unknown as Payslip;
}

test("savings by month: oldest first and adds up to the overall totals", () => {
  const list = [slip(2026, 2, 300, 400), slip(2026, 1, 200, 350)];
  const months = savingsByMonth(list);
  assert.deepEqual(months.map((m) => m.id), ["2026-01", "2026-02"]);
  assert.equal(months[0].total, 560);
  assert.equal(months.reduce((s, m) => s + m.total, 0), savingsFromPayslips(list).total);
});

test("CoinGecko chart keeps the last price of each day, oldest first", () => {
  const day = 86_400_000;
  const body = { prices: [[day * 2 + 10, 0.2], [day + 5, 0.1], [day + 500, 0.11], [day * 2 + 900, 0.21], ["x", 1], [day * 3, -1]] };
  assert.deepEqual(parseCoingeckoChart(body), [[day + 500, 0.11], [day * 2 + 900, 0.21]]);
  assert.deepEqual(parseCoingeckoChart({}), []);
});
