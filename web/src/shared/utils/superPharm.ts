/**
 * Super-Pharm as it appears on Cal/Leumi statements: with or without a space/hyphen
 * in Hebrew (`סופר פארם` / `סופרפארם`) and English (`Super-Pharm` / `Super Pharm`).
 */
export const SUPER_PHARM_RE =
  /super\s*[- ]?pharm|superpharm|סופר\s*-?\s*פארם/i;

/** Online branch — keep a separate display name when the statement says so. */
export const SUPER_PHARM_ONLINE_RE = /סופר\s*-?\s*פארם\s*אונליין|super\s*[- ]?pharm\s*online/i;

export function isSuperPharm(text: string): boolean {
  return SUPER_PHARM_RE.test(text);
}

export function isSuperPharmOnline(text: string): boolean {
  return SUPER_PHARM_ONLINE_RE.test(text);
}
