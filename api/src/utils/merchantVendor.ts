/** Trim user-entered English — saved mappings are never rewritten by chain roll-up rules. */
export function normalizeSavedMerchantEnglish(english: string): string {
  return english.trim();
}

/** Roll up chain/brand names only — never by mall (Big Galilot has many unrelated stores). */
export function canonicalMerchantEnglish(english: string, hebrew = ""): string {
  const n = english.trim();
  if (!n) return n;
  const text = `${hebrew} ${n}`;

  if (/leumi\s*bonus|לאומי\s*בונוס/i.test(text)) return "Leumi Bonus";
  if (/arcaff|ארקפה/i.test(text)) return "Arcaffe";
  if (/good\s*[- ]?pharm|גוד\s*פארם/i.test(text)) return "Good Pharm";
  if (/super\s*[- ]?pharm|superpharm|סופר\s*-?\s*פארם/i.test(text)) return "Super Pharm";
  if (/tiv\s*taam|טיב\s*טעם/i.test(text)) return "Tiv Taam";
  if (/shufersal|שופרסל/i.test(text)) return "Shufersal";
  if (/carrefour|קרפור/i.test(text)) return "Carrefour";
  if (/\bam:pm\b|am\s*pm/i.test(text)) return "AM:PM";
  if (/\bwolt\b|וולט/i.test(text) && !/tiv\s*taam|טיב\s*טעם/i.test(text)) return "Wolt";

  return n;
}

export function normalizeMerchantRules(rules: Record<string, { english: string; category?: string | null }>) {
  const out: typeof rules = {};
  for (const [hebrew, rule] of Object.entries(rules)) {
    out[hebrew] = {
      ...rule,
      english: normalizeSavedMerchantEnglish(rule.english || ""),
    };
  }
  return out;
}
