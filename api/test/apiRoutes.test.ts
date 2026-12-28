/** The real app over HTTP, on throwaway local storage: access, bad input, errors, simultaneous changes. */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const dir = mkdtempSync(path.join(tmpdir(), "api-routes-"));
Object.assign(process.env, {
  STORAGE: "local",
  DATA_DIR: dir,
  AUTH_USER_EGOR: "owner-throwaway",
  AUTH_PASSWORD_JULIA: "member-throwaway",
  AUTH_LABELS: "Owner,Member",
  AUTH_SECRET: "test",
  ASSISTANT_KEY: "assistant-throwaway",
  ANALYZER_URL: "http://127.0.0.1:9",
  KAS_BALANCE: "987654",
  FXCN_LOTS: "765",
  NODE_ENV: "test",
});

// Nothing outside this machine is contacted.
const realFetch = globalThis.fetch;
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) =>
  String(url).startsWith("http://127.0.0.1")
    ? realFetch(url, init)
    : Promise.reject(new Error("offline"))) as typeof fetch;

let server: Server;
let base = "";
let owner = "";
let member = "";

type Reply = { status: number; body: any; text: string };
async function call(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const res = await realFetch(base + url, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(5000), // a hanging request fails the test
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body: parsed, text };
}

before(async () => {
  writeFileSync(path.join(dir, "kaspa_price.json"), JSON.stringify({ updated_at: new Date().toISOString(), price_usdt: 0.1, source: "mexc" }));
  writeFileSync(path.join(dir, "fxcn_price.json"), JSON.stringify({ updated_at: new Date().toISOString(), nav_usd: 50, source: "finex" }));
  const { app } = await import("../src/app.js");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  owner = (await call("POST", "/api/auth/login", undefined, { username: "Owner", password: "owner-throwaway" })).body.token;
  member = (await call("POST", "/api/auth/login", undefined, { username: "Member", password: "member-throwaway" })).body.token;
  assert.ok(owner && member);
});
after(() => server.close());

test("no token, no data", async () => {
  for (const url of ["/api/months", "/api/home-data", "/api/payslips", "/api/investments", "/api/kaspa", "/api/rules", "/api/trips", "/api/trip-photos", "/api/charge-notes"]) {
    assert.equal((await call("GET", url)).status, 401, url);
  }
});

test("payslips, investments and budget changes are the owner's, however the path is written", async () => {
  for (const url of ["/api/payslips", "/api/Payslips/2026-01/pdf", "/api/investments", "/api/INVESTMENTS"]) {
    assert.equal((await call("GET", url, member)).status, 403, url);
  }
  for (const url of ["/api/fixed-charges", "/api/Fixed-Charges", "/api/LIVING-BUDGET/estimate", "/api/Regular-Charges/"]) {
    assert.equal((await call("PUT", url, member, { charges: [], overrides: {}, month: "2026-01", amount: 1 })).status, 403, url);
  }
  assert.equal((await call("GET", "/api/investments", owner)).status, 200);
});

test("the demo never shows the real holdings", async () => {
  for (const url of ["/api/demo/kaspa", "/api/demo/fxcn", "/api/demo/kaspa?refresh=1"]) {
    const r = await call("GET", url);
    assert.equal(r.status, 200, url);
    assert.ok(!/987654|765\b/.test(r.text), url);
  }
  assert.equal((await call("GET", "/api/kaspa", owner)).body.balance_kas, 987654);
});

test("bad input is a 400 with a JSON error, never a hang", async () => {
  const cases: [string, string, unknown][] = [
    ["POST", "/api/rules/entry", { hebrew: 5 }],
    ["POST", "/api/review/confirm", {}],
    ["POST", "/api/review/confirm", { hebrew: "x", keys: [1] }],
    ["PUT", "/api/review/progress", {}],
    ["PUT", "/api/rules", { x: null }],
    ["PUT", "/api/rules", []],
    ["PUT", "/api/fixed-charges", { charges: [null] }],
    ["PUT", "/api/living-budget", { segments: [{}] }],
    ["POST", "/api/exclusions", { key: 5 }],
    ["POST", "/api/exclusions", { transaction: { date: "2026-01-01", merchant_he: "x", charge_amount: "5" } }],
    ["POST", "/api/adjustments", { key: "2026-01-01|x|5.00", reimbursement: 0 }],
    ["DELETE", "/api/statements/%25E0", undefined],
    ["POST", "/api/exclusions", "{broken"],
    ["POST", "/api/charge-notes", {}],
    ["POST", "/api/charge-notes", { key: "2026-01-01|shop|5.00" }],
    ["POST", "/api/charge-notes", { key: "2026-01-01|shop|5.00", text: 5 }],
    ["POST", "/api/trips", {}],
    ["POST", "/api/trips", { trip: { id: "t", name: "", start: "x", end: "y" } }],
    ["POST", "/api/trips/remove", { id: 5 }],
    ["POST", "/api/trip-photos", {}],
    ["POST", "/api/trip-photos", { id: "t" }],
    ["POST", "/api/trip-photos", { id: "t", photo: "https://example.com/a.jpg" }],
  ];
  for (const [method, url, body] of cases) {
    const r = await call(method, url, owner, body);
    assert.equal(r.status, 400, `${method} ${url} ${JSON.stringify(body)} → ${r.status} ${r.text}`);
    assert.equal(typeof r.body?.error, "string", url);
    assert.ok(!r.text.includes("node_modules"), "no stack trace");
  }
  assert.equal((await call("GET", "/api/home-data?pace_months=abc", owner)).status, 200);
});

test("the assistant key reads, writes and removes charge notes, and nothing beyond its list", async () => {
  const key = { "X-Assistant-Key": "assistant-throwaway" };
  const notes = async () => (await call("GET", "/api/charge-notes", undefined, undefined, key)).body;
  const save = (body: unknown) => call("POST", "/api/charge-notes", undefined, body, key);
  assert.equal((await call("GET", "/api/charge-notes", undefined, undefined, { "X-Assistant-Key": "wrong" })).status, 401);

  // A second-card charge: the note is filed under the row the app builds from it ("card · merchant").
  const charge = { id: "XC|2026-03-14|CAFE ROMA|12.5|EUR|1", card: "XC", date: "2026-03-14", merchant: "CAFE ROMA", name_en: "Cafe Roma", amount: 12.5, currency: "EUR", charge_ils: 47.1, status: "pending" as const, category_en: "Tourism" };
  const { chargeNoteKey } = await import("../../core/spending/chargeNotes.js");
  const { extraChargeTransaction } = await import("../../core/spending/extraCharges.js");
  const transaction = { date: charge.date, merchant_he: `${charge.card} · ${charge.merchant}`, amount: charge.amount };
  const saved = await save({ transaction, text: "cozy cafe" });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.key, chargeNoteKey(extraChargeTransaction(charge)));
  assert.deepEqual((await notes()).entries.map((e: any) => [e.key, e.text]), [["2026-03-14|XC · CAFE ROMA|12.50", "cozy cafe"]]);

  // A new text replaces the old one, a request without text changes nothing, empty text removes the note.
  await save({ key: saved.body.key, text: "tea for two" });
  assert.equal((await save({ transaction })).status, 400);
  assert.equal((await notes()).entries[0].text, "tea for two");
  await save({ transaction, text: "" });
  assert.equal((await notes()).total, 0);

  assert.equal((await call("GET", "/api/trips", undefined, undefined, key)).status, 403);
  assert.equal((await call("GET", "/api/trip-photos", undefined, undefined, key)).status, 403);
  assert.equal((await call("POST", "/api/charge-notes/remove", undefined, {}, key)).status, 403);
});

test("a request without a JSON body never wipes the rules", async () => {
  assert.equal((await call("PUT", "/api/rules", owner, { חנות: { english: "Shop", category: null } })).status, 200);
  assert.equal((await call("PUT", "/api/rules", owner, "x", { "Content-Type": "text/plain" })).status, 400);
  assert.equal((await call("GET", "/api/rules", owner)).body["חנות"].english, "Shop");
});

test("large bodies are refused before login and accepted after", async () => {
  const big = JSON.stringify({ username: "x".repeat(200_000) });
  assert.equal((await call("POST", "/api/auth/login", undefined, big)).status, 413);
  assert.equal((await call("PUT", "/api/rules", undefined, big)).status, 401);
  const progress = { reviewed_transactions: Array.from({ length: 20_000 }, (_, i) => `2026-01-01|merchant|${i}.00`) };
  assert.equal((await call("PUT", "/api/review/progress", owner, progress)).status, 200);
});

test("changes sent at the same moment are all kept", async () => {
  const n = 12;
  const each = (send: (i: number) => Promise<Reply>) => Promise.all(Array.from({ length: n }, (_, i) => send(i)));
  await each((i) => call("POST", "/api/exclusions", owner, { key: `2026-01-01|shop${i}|5.00` }));
  await each((i) => call("POST", "/api/adjustments", owner, { key: `2026-01-01|shop${i}|5.00`, reimbursement: 1 }));
  await each((i) => call("POST", "/api/rules/entry", owner, { hebrew: `shop${i}`, english: `Shop ${i}` }));
  const trip = (i: number) => ({ id: `trip-${i}`, name: `Trip ${i}`, start: "2026-01-01", end: "2026-01-05", include: [], exclude: [] });
  await each((i) => call("POST", "/api/trips", owner, { trip: trip(i) }));
  await each((i) => call("POST", "/api/charge-notes", owner, { key: `2026-01-01|shop${i}|5.00`, text: `note ${i}` }));
  assert.equal((await call("GET", "/api/trips", owner)).body.trips.length, n);
  assert.equal((await call("GET", "/api/charge-notes", owner)).body.total, n);
  await Promise.all([0, 1, 2].map((i) => call("POST", "/api/trips/remove", owner, { id: `trip-${i}` })));
  assert.equal((await call("GET", "/api/trips", owner)).body.trips.length, n - 3);
  // No JSON body: nothing is saved or removed.
  for (const url of ["/api/trips", "/api/trips/remove", "/api/charge-notes"]) {
    assert.equal((await call("POST", url, owner, "x", { "Content-Type": "text/plain" })).status, 400, url);
  }
  assert.equal((await call("GET", "/api/trips", owner)).body.trips.length, n - 3);
  assert.equal((await call("GET", "/api/charge-notes", owner)).body.total, n);
  assert.equal((await call("GET", "/api/exclusions", owner)).body.total, n);
  assert.equal((await call("GET", "/api/adjustments", owner)).body.total, n);
  const rules = (await call("GET", "/api/rules", owner)).body;
  assert.equal(Object.keys(rules).filter((k) => k.startsWith("shop")).length, n);
});

test("a trip's photo: set, kept when the trip is saved, removed by hand and with the trip", async () => {
  const photo = (mark: string) => `data:image/jpeg;base64,/9j/${mark.repeat(40)}`;
  const photos = async () => (await call("GET", "/api/trip-photos", owner)).body.photos;
  const set = (id: string, value: string | null) => call("POST", "/api/trip-photos", owner, { id, photo: value });
  const trip = (id: string, name: string) => ({ id, name, start: "2026-02-01", end: "2026-02-05", include: [], exclude: [] });
  for (const id of ["pic-a", "pic-b"]) await call("POST", "/api/trips", owner, { trip: trip(id, id) });

  assert.deepEqual(await photos(), {});
  assert.equal((await set("no-such-trip", photo("A"))).status, 404);
  await Promise.all([set("pic-a", photo("A")), set("pic-b", photo("B"))]);
  assert.deepEqual(await photos(), { "pic-a": photo("A"), "pic-b": photo("B") });

  // The trip itself never carries the photo, and saving it does not touch the photo.
  const saved = await call("POST", "/api/trips", owner, { trip: trip("pic-a", "Renamed") });
  assert.ok(!saved.text.includes("data:image"));
  assert.equal((await photos())["pic-a"], photo("A"));

  await set("pic-a", photo("C"));
  assert.equal((await photos())["pic-a"], photo("C"));
  await set("pic-a", null);
  assert.deepEqual(await photos(), { "pic-b": photo("B") });
  await call("POST", "/api/trips/remove", owner, { id: "pic-b" });
  assert.deepEqual(await photos(), {});
  await call("POST", "/api/trips/remove", owner, { id: "pic-a" });
});

test("a sleeping analyzer is a clear 503 on Sync, not a hanging request", async () => {
  const r = await call("POST", "/api/sync", owner, {});
  assert.equal(r.status, 503);
  assert.match(r.body.error, /waking up/);
});

test("sign-in: 429 after ten wrong passwords, and a forged address does not help", async () => {
  const attempt = (password: string, i = 0) =>
    call("POST", "/api/auth/login", undefined, { username: "Owner", password }, { "X-Forwarded-For": `198.51.100.${i}, 203.0.113.9` });
  for (let i = 0; i < 10; i += 1) assert.equal((await attempt("wrong", i)).status, 401);
  const blocked = await attempt("owner-throwaway", 77);
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Too many/);
  const elsewhere = await call("POST", "/api/auth/login", undefined, { username: "Owner", password: "owner-throwaway" });
  assert.equal(elsewhere.status, 200);
});
