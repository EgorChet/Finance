import * as local from "./local.js";
import * as supabase from "./supabase.js";
import { useLocalFileStorage } from "./paths.js";
import { withLock } from "../utils/locks.js";
import { invalidateStatementsCache, readStatementsWithCache } from "./statementsCache.js";

/** Supabase by default when credentials are set; STORAGE=local forces disk files. */
const store = useLocalFileStorage() ? local : supabase;

async function readStatementsRaw(): Promise<import("../types.js").StatementsData> {
  return store.readStatements();
}

export async function readStatements(): Promise<import("../types.js").StatementsData> {
  return readStatementsWithCache(readStatementsRaw);
}

async function writeStatements(data: import("../types.js").StatementsData): Promise<void> {
  try {
    await store.writeStatements(data);
  } finally {
    invalidateStatementsCache();
  }
}

/**
 * Read the statements fresh, change them, and write them back if `change` says so, one change at a time.
 * Keep slow work (the analyzer) outside: everyone else waits.
 */
export function updateStatements<T>(
  change: (data: import("../types.js").StatementsData) => Promise<{ save: boolean; result: T }>,
): Promise<T> {
  return withLock("statements", async () => {
    const data = await readStatementsRaw();
    const { save, result } = await change(data);
    if (save) await writeStatements(data);
    return result;
  });
}

export const discoverXlsxFiles = store.discoverXlsxFiles;
export const fileHash = store.fileHash;
export const saveUploadedXlsx = store.saveUploadedXlsx;
export const readRules = store.readRules;
export const writeRules = store.writeRules;
export const readReviewProgress = store.readReviewProgress;
export const writeReviewProgress = store.writeReviewProgress;
export const readExclusions = store.readExclusions;
export const writeExclusions = store.writeExclusions;
export const readAdjustments = store.readAdjustments;
export const writeAdjustments = store.writeAdjustments;
export const readFixedCharges = store.readFixedCharges;
export const writeFixedCharges = store.writeFixedCharges;
export const readExtraCharges = store.readExtraCharges;
export const writeExtraCharges = store.writeExtraCharges;
export const readChargeNotes = store.readChargeNotes;
export const writeChargeNotes = store.writeChargeNotes;
export const readTrips = store.readTrips;
export const writeTrips = store.writeTrips;
export const readTripPhotos = store.readTripPhotos;
export const writeTripPhotos = store.writeTripPhotos;
export const readLivingBudget = store.readLivingBudget;
export const writeLivingBudget = store.writeLivingBudget;
export const readFxFallback = store.readFxFallback;
export const writeFxFallback = store.writeFxFallback;
export const readKaspaPriceCache = store.readKaspaPriceCache;
export const writeKaspaPriceCache = store.writeKaspaPriceCache;
export const readFxcnPriceCache = store.readFxcnPriceCache;
export const writeFxcnPriceCache = store.writeFxcnPriceCache;
export const readInvestments = store.readInvestments;
export const writeInvestments = store.writeInvestments;
export const readUploadJobs = store.readUploadJobs;
export const writeUploadJobs = store.writeUploadJobs;
export const readPaceSettings = store.readPaceSettings;
export const writePaceSettings = store.writePaceSettings;
export const readLabelSuggestions = store.readLabelSuggestions;
export const writeLabelSuggestions = store.writeLabelSuggestions;
export const readRegularCharges = store.readRegularCharges;
export const writeRegularCharges = store.writeRegularCharges;
export const readPayslips = store.readPayslips;
export const writePayslips = store.writePayslips;
export const savePayslipPdf = store.savePayslipPdf;
export const readPayslipPdf = store.readPayslipPdf;
export const deletePayslipPdf = store.deletePayslipPdf;
