import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SUPER_PHARM_RE,
  isSuperPharm,
  isSuperPharmOnline,
} from "../../web/src/shared/utils/superPharm.ts";

/** Real Cal card 2553 spellings (Dec 2026 cycle) — logo + brand must hit every row. */
const CAL_SUPER_PHARM = [
  "סופר פארם ביג פולג", // ₪74.10, 08.12, עסקה בקליטה
  "סופרפארם קניון רננים", // ₪27.90, 07.12 — was missing the logo (no space)
  "סופר פארם ביג פולג", // ₪141.80, 03.12
  "סופר פארם אגמים נתניה", // ₪9, 29.11
  "סופר פארם ביג פולג", // ₪40.90, 10.11
];

test("Cal Super-Pharm spellings all match the shared logo/name regex", () => {
  for (const he of CAL_SUPER_PHARM) {
    assert.equal(isSuperPharm(he), true, he);
    assert.equal(SUPER_PHARM_RE.test(he), true, he);
  }
});

test("Super Pharm English with a space matches (and hyphen / glued forms)", () => {
  for (const en of ["Super Pharm", "Super-Pharm", "SUPERPHARM", "super pharm"]) {
    assert.equal(isSuperPharm(en), true, en);
  }
});

test("Super-Pharm Online stays distinct; gas and Agamim supermarket are not Super-Pharm", () => {
  assert.equal(isSuperPharmOnline("סופר פארם אונליין"), true);
  assert.equal(isSuperPharmOnline("Super-Pharm Online"), true);
  assert.equal(isSuperPharm("סופרגז"), false);
  assert.equal(isSuperPharm("סופר אגמים נתניה"), false);
  assert.equal(isSuperPharm("מרכולית אגמים"), false);
});

test("logo module wires the same Super-Pharm regex", async () => {
  const src = await import("node:fs/promises").then((fs) =>
    fs.readFile(new URL("../../web/src/shared/utils/merchantLogos.ts", import.meta.url), "utf8"),
  );
  assert.match(src, /SUPER_PHARM_RE/);
  assert.doesNotMatch(src, /\[\/super-\?pharm\|סופר פארם\/i/);
});
