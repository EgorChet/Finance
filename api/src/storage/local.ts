import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type {
  ExclusionsData,
  AdjustmentsData,
  FixedChargesData,
  FxFallbackData,
  KaspaPriceCache,
  FxcnPriceCache,
  InvestmentsData,
  LivingBudgetData,
  MerchantRules,
  ReviewProgressData,
  PayslipsData,
  StatementsData,
  UploadJobsData,
} from "../types.js";
import { DATA_DIR, STATEMENTS_DIR, useLocalFileStorage } from "./paths.js";
import type { ExtraChargesData } from "../../../core/spending/extraCharges.js";
import type { ChargeNotesData } from "../../../core/spending/chargeNotes.js";
import type { TripsData } from "../../../core/spending/trips.js";
import type { TripPhotosData } from "../../../core/spending/tripPhotos.js";

export type { UploadJobsData };

const STATEMENTS_PATH = path.join(DATA_DIR, "statements.json");
const RULES_PATH = path.join(DATA_DIR, "merchant_rules.json");
const REVIEW_PATH = path.join(DATA_DIR, "review_progress.json");
const EXCLUSIONS_PATH = path.join(DATA_DIR, "user_exclusions.json");
const ADJUSTMENTS_PATH = path.join(DATA_DIR, "user_adjustments.json");
const FIXED_CHARGES_PATH = path.join(DATA_DIR, "user_fixed_charges.json");
const EXTRA_CHARGES_PATH = path.join(DATA_DIR, "user_extra_charges.json");
const CHARGE_NOTES_PATH = path.join(DATA_DIR, "user_charge_notes.json");
const TRIPS_PATH = path.join(DATA_DIR, "user_trips.json");
const TRIP_PHOTOS_PATH = path.join(DATA_DIR, "user_trip_photos.json");
const LIVING_BUDGET_PATH = path.join(DATA_DIR, "user_living_budget.json");
const PACE_SETTINGS_PATH = path.join(DATA_DIR, "user_pace_settings.json");
const LABEL_SUGGESTIONS_PATH = path.join(DATA_DIR, "label_suggestions.json");
const REGULAR_CHARGES_PATH = path.join(DATA_DIR, "regular_charges.json");
const FX_FALLBACK_PATH = path.join(DATA_DIR, "fx_fallback.json");
const KASPA_PRICE_PATH = path.join(DATA_DIR, "kaspa_price.json");
const FXCN_PRICE_PATH = path.join(DATA_DIR, "fxcn_price.json");
const INVESTMENTS_PATH = path.join(DATA_DIR, "investments.json");
const UPLOAD_JOBS_PATH = path.join(DATA_DIR, "upload_jobs.json");
const XLSX_DIRS = [STATEMENTS_DIR];

export function fileHash(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function readStatements(): Promise<StatementsData> {
  try {
    const raw = await fs.readFile(STATEMENTS_PATH, "utf-8");
    return JSON.parse(raw) as StatementsData;
  } catch {
    return { statements: {}, updated_at: null };
  }
}

export async function writeStatements(data: StatementsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(STATEMENTS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readRules(): Promise<MerchantRules> {
  try {
    const raw = await fs.readFile(RULES_PATH, "utf-8");
    return JSON.parse(raw) as MerchantRules;
  } catch {
    return {};
  }
}

export async function writeRules(rules: MerchantRules): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(RULES_PATH, JSON.stringify(rules, null, 2), "utf-8");
}

export async function readReviewProgress(): Promise<ReviewProgressData> {
  try {
    const raw = await fs.readFile(REVIEW_PATH, "utf-8");
    const data = JSON.parse(raw) as ReviewProgressData;
    return {
      reviewed_transactions: data.reviewed_transactions || [],
      reviewed_merchants: data.reviewed_merchants || [],
    };
  } catch {
    return { reviewed_transactions: [], reviewed_merchants: [] };
  }
}

export async function writeReviewProgress(data: ReviewProgressData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(REVIEW_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readExclusions(): Promise<ExclusionsData> {
  try {
    const raw = await fs.readFile(EXCLUSIONS_PATH, "utf-8");
    const data = JSON.parse(raw) as ExclusionsData;
    return {
      entries: data.entries || [],
      restored_keys: data.restored_keys || [],
      updated_at: data.updated_at ?? null,
    };
  } catch {
    return { entries: [], restored_keys: [], updated_at: null };
  }
}

export async function writeExclusions(data: ExclusionsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(EXCLUSIONS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readAdjustments(): Promise<AdjustmentsData> {
  try {
    const raw = await fs.readFile(ADJUSTMENTS_PATH, "utf-8");
    const data = JSON.parse(raw) as AdjustmentsData;
    return {
      entries: data.entries || [],
      updated_at: data.updated_at ?? null,
    };
  } catch {
    return { entries: [], updated_at: null };
  }
}

export async function writeAdjustments(data: AdjustmentsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(ADJUSTMENTS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readFixedCharges(): Promise<FixedChargesData> {
  try {
    const raw = await fs.readFile(FIXED_CHARGES_PATH, "utf-8");
    const data = JSON.parse(raw) as FixedChargesData;
    return { charges: data.charges || [], updated_at: data.updated_at ?? null };
  } catch {
    return { charges: [], updated_at: null };
  }
}

export async function writeFixedCharges(data: FixedChargesData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(FIXED_CHARGES_PATH, JSON.stringify(data, null, 2), "utf-8");
}

/** Charges from a second card. A missing file is an empty list; a broken one throws (never overwrite it). */
export async function readExtraCharges(): Promise<ExtraChargesData> {
  let raw: string;
  try {
    raw = await fs.readFile(EXTRA_CHARGES_PATH, "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { charges: [], updated_at: null };
    throw e;
  }
  const data = JSON.parse(raw) as ExtraChargesData;
  return { charges: data.charges || [], updated_at: data.updated_at ?? null };
}

export async function writeExtraCharges(data: ExtraChargesData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(EXTRA_CHARGES_PATH, JSON.stringify(data, null, 2), "utf-8");
}

/** Notes on single charges. A missing file is an empty list; a broken one throws (never overwrite it). */
export async function readChargeNotes(): Promise<ChargeNotesData> {
  let raw: string;
  try {
    raw = await fs.readFile(CHARGE_NOTES_PATH, "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { entries: [], updated_at: null };
    throw e;
  }
  const data = JSON.parse(raw) as ChargeNotesData;
  return { entries: data.entries || [], updated_at: data.updated_at ?? null };
}

export async function writeChargeNotes(data: ChargeNotesData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(CHARGE_NOTES_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readTrips(): Promise<TripsData> {
  let raw: string;
  try {
    raw = await fs.readFile(TRIPS_PATH, "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { trips: [], updated_at: null };
    throw e;
  }
  const data = JSON.parse(raw) as TripsData;
  return { trips: data.trips || [], updated_at: data.updated_at ?? null };
}

export async function writeTrips(data: TripsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(TRIPS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readTripPhotos(): Promise<TripPhotosData> {
  let raw: string;
  try {
    raw = await fs.readFile(TRIP_PHOTOS_PATH, "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { photos: {}, updated_at: null };
    throw e;
  }
  const data = JSON.parse(raw) as TripPhotosData;
  return { photos: data.photos || {}, updated_at: data.updated_at ?? null };
}

export async function writeTripPhotos(data: TripPhotosData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(TRIP_PHOTOS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readLivingBudget(): Promise<LivingBudgetData> {
  try {
    const raw = await fs.readFile(LIVING_BUDGET_PATH, "utf-8");
    const data = JSON.parse(raw) as LivingBudgetData;
    return {
      segments: data.segments || [],
      month_topups: data.month_topups || [],
      month_estimates: data.month_estimates || [],
      updated_at: data.updated_at ?? null,
    };
  } catch {
    return { segments: [], month_topups: [], month_estimates: [], updated_at: null };
  }
}

export async function writeLivingBudget(data: LivingBudgetData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(LIVING_BUDGET_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readFxFallback(): Promise<FxFallbackData> {
  try {
    const raw = await fs.readFile(FX_FALLBACK_PATH, "utf-8");
    const data = JSON.parse(raw) as Partial<FxFallbackData>;
    return { updated: data.updated ?? "", rates: data.rates ?? {} };
  } catch {
    return { updated: "", rates: {} };
  }
}

export async function writeFxFallback(data: FxFallbackData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FX_FALLBACK_PATH, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export async function readKaspaPriceCache(): Promise<KaspaPriceCache> {
  try {
    const raw = await fs.readFile(KASPA_PRICE_PATH, "utf-8");
    const data = JSON.parse(raw) as Partial<KaspaPriceCache>;
    return {
      updated_at: data.updated_at ?? "",
      price_usdt: data.price_usdt ?? 0,
      source: data.source,
    };
  } catch {
    return { updated_at: "", price_usdt: 0 };
  }
}

export async function writeKaspaPriceCache(data: KaspaPriceCache): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(KASPA_PRICE_PATH, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export async function readFxcnPriceCache(): Promise<FxcnPriceCache> {
  try {
    const raw = await fs.readFile(FXCN_PRICE_PATH, "utf-8");
    const data = JSON.parse(raw) as Partial<FxcnPriceCache>;
    return {
      updated_at: data.updated_at ?? "",
      nav_usd: data.nav_usd ?? 0,
      source: data.source,
    };
  } catch {
    return { updated_at: "", nav_usd: 0 };
  }
}

export async function writeFxcnPriceCache(data: FxcnPriceCache): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FXCN_PRICE_PATH, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export async function readInvestments(): Promise<InvestmentsData> {
  try {
    return JSON.parse(await fs.readFile(INVESTMENTS_PATH, "utf-8")) as InvestmentsData;
  } catch {
    return {};
  }
}

export async function writeInvestments(data: InvestmentsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(INVESTMENTS_PATH, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export async function readUploadJobs(): Promise<UploadJobsData> {
  try {
    const raw = await fs.readFile(UPLOAD_JOBS_PATH, "utf-8");
    const data = JSON.parse(raw) as UploadJobsData;
    return { jobs: data.jobs || {} };
  } catch {
    return { jobs: {} };
  }
}

export async function writeUploadJobs(data: UploadJobsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(UPLOAD_JOBS_PATH, JSON.stringify(data, null, 2) + "\n", "utf-8");
}

export async function discoverXlsxFiles(): Promise<string[]> {
  // Folder sync is only for STORAGE=local. With Supabase, use Upload in the app.
  if (!useLocalFileStorage()) return [];

  const found = new Set<string>();
  for (const dir of XLSX_DIRS) {
    try {
      const entries = await fs.readdir(dir);
      for (const name of entries) {
        if (name.endsWith(".xlsx")) {
          found.add(path.join(dir, name));
        }
      }
    } catch {
      /* skip missing dirs */
    }
  }
  return [...found].sort();
}

export async function saveUploadedXlsx(filename: string, buffer: Buffer): Promise<string> {
  // With Supabase the parsed report is stored in the DB; no need to keep the .xlsx on disk.
  if (!useLocalFileStorage()) return `upload:${filename}`;

  await fs.mkdir(STATEMENTS_DIR, { recursive: true });
  const dest = path.join(STATEMENTS_DIR, filename);
  await fs.writeFile(dest, buffer);
  return dest;
}

export { DATA_DIR, STATEMENTS_PATH, RULES_PATH };

/** Pace settings (cycle day, pace options, manual cycle spend). Raw JSON; normalized by the caller. */
export async function readPaceSettings(): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(PACE_SETTINGS_PATH, "utf-8"));
  } catch {
    return null;
  }
}

export async function writePaceSettings(data: Record<string, unknown>): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PACE_SETTINGS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readLabelSuggestions(): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(LABEL_SUGGESTIONS_PATH, "utf-8"));
  } catch {
    return null;
  }
}

export async function writeLabelSuggestions(data: Record<string, unknown>): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(LABEL_SUGGESTIONS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export async function readRegularCharges(): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(REGULAR_CHARGES_PATH, "utf-8"));
  } catch {
    return null;
  }
}

export async function writeRegularCharges(data: Record<string, unknown>): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(REGULAR_CHARGES_PATH, JSON.stringify(data, null, 2), "utf-8");
}

const PAYSLIPS_PATH = path.join(DATA_DIR, "payslips.json");
const PAYSLIP_PDF_DIR = path.join(DATA_DIR, "payslips");

export async function readPayslips(): Promise<PayslipsData> {
  try {
    return JSON.parse(await fs.readFile(PAYSLIPS_PATH, "utf-8")) as PayslipsData;
  } catch {
    return { payslips: {}, updated_at: null };
  }
}

export async function writePayslips(data: PayslipsData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  data.updated_at = new Date().toISOString();
  await fs.writeFile(PAYSLIPS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

/** Keys are file names made by the payslip service (hash + .pdf): never a path. */
function payslipPdfPath(key: string): string {
  if (!/^[\w-]+\.pdf$/.test(key)) throw new Error("Invalid payslip file key");
  return path.join(PAYSLIP_PDF_DIR, key);
}

export async function savePayslipPdf(key: string, bytes: Buffer): Promise<void> {
  await fs.mkdir(PAYSLIP_PDF_DIR, { recursive: true });
  await fs.writeFile(payslipPdfPath(key), bytes);
}

export async function readPayslipPdf(key: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(payslipPdfPath(key));
  } catch {
    return null;
  }
}

export async function deletePayslipPdf(key: string): Promise<void> {
  await fs.rm(payslipPdfPath(key), { force: true });
}
