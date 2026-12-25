/**
 * Notes on single charges: kept in their own store, keyed so that a re-uploaded statement or a
 * pending foreign charge that posts with its real shekel amount still finds its note.
 * Run: npm test (in api/).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Local file storage in a throwaway folder — never touches real data.
process.env.STORAGE = "local";
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "finance-notes-"));

const core = await import("../../core/spending/chargeNotes.js");
const api = await import("../src/services/chargeNotes.js");

// Made-up shop and amounts: this repo is public.
const pending = { date: "2026-03-14", merchant_he: "CAFE ROMA", amount: 12.5, charge_amount: 47.1 };
const posted = { ...pending, charge_amount: 46.83 };

test("the key ignores the shekel charge, so a posted charge keeps the pending one's note", () => {
  assert.equal(core.chargeNoteKey(pending), "2026-03-14|CAFE ROMA|12.50");
  assert.equal(core.chargeNoteKey(posted), core.chargeNoteKey(pending));
  assert.equal(core.chargeNoteKey({ ...pending, date: "2026-03-14T00:00:00" }), "2026-03-14|CAFE ROMA|12.50");
  assert.notEqual(core.chargeNoteKey({ ...pending, amount: 13 }), core.chargeNoteKey(pending));
});

test("a second-card charge (merchant starts with the card) gets its own key", () => {
  assert.equal(core.chargeNoteKey({ date: "2026-03-14", merchant_he: "XC · CAFE ROMA", amount: 12.5 }), "2026-03-14|XC · CAFE ROMA|12.50");
});

test("text is one trimmed line of at most 200 characters", () => {
  assert.equal(core.cleanChargeNoteText("  cozy cafe\n near   the square  "), "cozy cafe near the square");
  assert.equal(core.cleanChargeNoteText("я".repeat(250)).length, core.CHARGE_NOTE_MAX_LENGTH);
  assert.equal(core.cleanChargeNoteText(undefined), "");
});

test("keys are checked", () => {
  assert.equal(core.normalizeChargeNoteKey("2026-03-14|CAFE ROMA|12.5"), "2026-03-14|CAFE ROMA|12.50");
  assert.equal(core.normalizeChargeNoteKey("CAFE ROMA|12.5"), null);
  assert.equal(core.normalizeChargeNoteKey("2026-03-14||12.5"), null);
  assert.equal(core.normalizeChargeNoteKey("2026-03-14|CAFE ROMA|abc"), null);
  assert.throws(() => core.setChargeNote({ entries: [] }, "bad", "x"));
});

test("setting replaces the old note and empty text removes it", () => {
  const key = core.chargeNoteKey(pending);
  let data = core.setChargeNote({ entries: [] }, key, "first", "t1");
  data = core.setChargeNote(data, key, "second", "t2");
  assert.deepEqual(data.entries, [{ key, text: "second", updated_at: "t2" }]);
  data = core.setChargeNote(data, key, "   ");
  assert.deepEqual(data.entries, []);
});

test("the map skips broken rows", () => {
  const map = core.chargeNotesMap([
    { key: "2026-03-14|CAFE ROMA|12.5", text: " cozy " },
    { key: "broken", text: "x" },
    { key: "2026-03-15|SHOP|3", text: "" },
  ]);
  assert.deepEqual([...map.entries()], [["2026-03-14|CAFE ROMA|12.50", "cozy"]]);
});

test("the API saves, lists and removes a note in its own store", async () => {
  const key = api.chargeNoteKeyFromBody({ transaction: pending });
  assert.equal(key, "2026-03-14|CAFE ROMA|12.50");
  assert.equal(api.chargeNoteKeyFromBody({ transaction: { date: "2026-03-14" } }), null);
  assert.equal(api.chargeNoteKeyFromBody({ key: "2026-03-14|CAFE ROMA|12.5" }), key);

  // Two saves at once both land (the second wins for the same charge, the other charge keeps its own).
  const other = api.chargeNoteKeyFromBody({ transaction: { date: "2026-03-15", merchant_he: "MUSEUM", amount: 20 } })!;
  await Promise.all([api.saveChargeNote(key!, "cozy cafe"), api.saveChargeNote(other, "tickets for two")]);
  let list = await api.listChargeNotes();
  assert.deepEqual(list.map((e) => [e.key, e.text]).sort(), [[key, "cozy cafe"], [other, "tickets for two"]].sort());

  const saved = await api.saveChargeNote(key!, "");
  assert.equal(saved.text, "");
  list = await api.listChargeNotes();
  assert.deepEqual(list.map((e) => e.key), [other]);
});
