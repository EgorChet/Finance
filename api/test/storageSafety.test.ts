/** A failed database read must never look like an empty store: the next save would wipe the data. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StatementsData } from "../src/types.js";

Object.assign(process.env, {
  STORAGE: "supabase",
  SUPABASE_URL: "http://supabase.invalid",
  SUPABASE_SERVICE_KEY: "test",
  ANALYZER_URL: "http://analyzer.invalid",
  AUX_CACHE_REFRESH_MS: "0",
  NODE_ENV: "test",
});

// A small stand-in for the database: rows by id, and a switch that makes reads fail.
const rows = new Map<string, unknown>();
let readsFail = false;
let writes = 0;
let analyzer: (body: any) => Promise<unknown> = async () => ({});
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("http://analyzer.invalid")) return Response.json(await analyzer(JSON.parse(String(init?.body))));
  if (!url.startsWith("http://supabase.invalid")) throw new Error("offline");
  if (init?.method === "POST") {
    const { id, data } = JSON.parse(String(init.body));
    rows.set(id, data);
    writes += 1;
    return new Response(null, { status: 201 });
  }
  if (readsFail) return new Response("internal detail", { status: 500 });
  const id = /id=eq\.(\w+)/.exec(url)![1]!;
  return Response.json(rows.has(id) ? [{ data: structuredClone(rows.get(id)) }] : []);
}) as typeof fetch;

const { addExclusion, loadExcludedKeys } = await import("../src/services/exclusions.js");
const { setMonthEstimate } = await import("../src/services/livingBudget.js");
const { saveChargeNote, listChargeNotes } = await import("../src/services/chargeNotes.js");
const { saveTrip, removeTrip, saveTripPhoto, loadTripPhotos } = await import("../src/services/trips.js");
const { ensureAuxCachesFresh } = await import("../src/middleware/auxCache.js");
const { reanalyzeStored } = await import("../src/services/reanalyze.js");
const { readStatements, updateStatements } = await import("../src/storage/index.js");

async function whileReadsFail(task: () => Promise<void>): Promise<void> {
  readsFail = true;
  try {
    await task();
  } finally {
    readsFail = false;
  }
}

test("settings that were never read are an error, not an empty budget", async () => {
  await whileReadsFail(() => assert.rejects(ensureAuxCachesFresh(), /Supabase read failed/));
});

test("a failed read stops the save and keeps what is stored", async () => {
  rows.set("exclusions", { entries: [{ key: "2026-01-01|a|1.00", source: "user" }], restored_keys: [] });
  rows.set("living_budget", { segments: [{ amount: 100, from_month: "2026-01", through_month: "2026-12" }], month_topups: [] });
  const before = writes;
  await whileReadsFail(async () => {
    await assert.rejects(addExclusion("2026-01-02|b|2.00"));
    await assert.rejects(setMonthEstimate("2026-02", 200));
    await assert.rejects(listChargeNotes());
    await assert.rejects(saveChargeNote("2026-01-01|a|1.00", "x"));
    await assert.rejects(saveTrip({ id: "t", name: "T", start: "2026-01-01", end: "2026-01-02", include: [], exclude: [] }));
    await assert.rejects(removeTrip("t"));
    await assert.rejects(loadTripPhotos());
    await assert.rejects(saveTripPhoto("t", null));
  });
  assert.equal(writes, before);
  // The estimate is added to the stored budget even when nothing was cached yet.
  await setMonthEstimate("2026-02", 200);
  assert.equal((rows.get("living_budget") as { segments: unknown[] }).segments.length, 1);
});

test("after a first good read, a failed refresh keeps the last values", async () => {
  await ensureAuxCachesFresh();
  assert.ok(loadExcludedKeys().has("2026-01-01|a|1.00"));
  await whileReadsFail(() => ensureAuxCachesFresh());
  assert.ok(loadExcludedKeys().has("2026-01-01|a|1.00"));
});

function entry(key: string, merchant: string) {
  return {
    billing_key: key, month_label: key, source_file: "", source_path: "", file_hash: key, saved_at: "t",
    report: {
      metadata: { billing_date: key }, total_spent: 1, transaction_count: 1, date_range: [key, key],
      by_category: [], top_merchants: [], unknown_merchants: [],
      transactions: [{ date: key, merchant_he: merchant, merchant_en: merchant, amount: 1, charge_amount: 1, category_he: null, category_en: "X" }],
    },
  };
}

test("a slow re-label keeps a statement uploaded, and one deleted, while it ran", async () => {
  rows.set("statements", { statements: { "2026-01-10": entry("2026-01-10", "a"), "2026-02-10": entry("2026-02-10", "b") }, updated_at: null });
  analyzer = async (body) => {
    await updateStatements(async (data) => {
      data.statements["2026-03-10"] = entry("2026-03-10", "new") as any;
      delete data.statements["2026-02-10"];
      return { save: true, result: null };
    });
    const statements = body.statements.statements;
    for (const e of Object.values<any>(statements)) e.report.transactions[0].merchant_en = "relabelled";
    return { statements, updated_count: 2 };
  };
  await reanalyzeStored(false);
  const stored = (rows.get("statements") as StatementsData).statements;
  assert.deepEqual(Object.keys(stored).sort(), ["2026-01-10", "2026-03-10"]);
  assert.equal(stored["2026-01-10"]!.report.transactions[0]!.merchant_en, "relabelled");
  assert.deepEqual(Object.keys((await readStatements()).statements).sort(), ["2026-01-10", "2026-03-10"]);
});
