/**
 * Supabase storage adapter — default when SUPABASE_URL + SUPABASE_SERVICE_KEY are set.
 * Set STORAGE=local only for fully offline file-based dev.
 */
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
  PayslipsData,
  ReviewProgressData,
  StatementsData,
} from "../types.js";
import * as local from "./local.js";
import type { ExtraChargesData } from "../../../core/spending/extraCharges.js";
import type { ChargeNotesData } from "../../../core/spending/chargeNotes.js";
import type { TripsData } from "../../../core/spending/trips.js";
import type { TripPhotosData } from "../../../core/spending/tripPhotos.js";

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || "";

export function supabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

/** Long enough for a slow database, short enough that a stuck connection never hangs a request. */
const DB_TIMEOUT_MS = 30_000;
const FILE_TIMEOUT_MS = 60_000;

async function supabaseFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    ...init,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init?.headers || {}),
    },
  });
}

/**
 * One app_state row, or undefined when there is no such row yet.
 * A failed read throws. It must never look like an empty store: the next save would then
 * overwrite everything with just the new entry, and screens would show wrong totals.
 */
async function readState<T>(id: string): Promise<T | undefined> {
  const res = await supabaseFetch(`app_state?id=eq.${id}&select=data`);
  if (!res.ok) throw new Error(`Supabase read failed (${res.status}): ${id}`);
  const rows = (await res.json()) as { data: T }[];
  return rows[0]?.data ?? undefined;
}

/** Price and rate caches only: they can be fetched again, so a failed read counts as "nothing cached". */
async function readCacheState<T>(id: string): Promise<T | undefined> {
  try {
    return await readState<T>(id);
  } catch (e) {
    console.warn(e instanceof Error ? e.message : `Supabase read failed: ${id}`);
    return undefined;
  }
}

async function writeState(id: string, data: unknown): Promise<void> {
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id, data }),
  });
  if (!res.ok) await failed("write", res);
}

/** The database's own answer goes to the log only; the message may be shown in the app. */
async function failed(what: string, res: Response): Promise<never> {
  console.error(`Supabase ${what} failed (${res.status}):`, (await res.text()).slice(0, 500));
  throw new Error(`Supabase ${what} failed (${res.status})`);
}

export async function readStatements(): Promise<StatementsData> {
  if (!supabaseConfigured()) return local.readStatements();
  return (await readState<StatementsData>("statements")) || { statements: {}, updated_at: null };
}

export async function writeStatements(data: StatementsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeStatements(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("statements", data);
}

export async function readRules(): Promise<MerchantRules> {
  if (!supabaseConfigured()) return local.readRules();
  return (await readState<MerchantRules>("rules")) || {};
}

export async function writeRules(rules: MerchantRules): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeRules(rules);
    return;
  }
  await writeState("rules", rules);
}

export async function readReviewProgress(): Promise<ReviewProgressData> {
  if (!supabaseConfigured()) return local.readReviewProgress();
  return (await readState<ReviewProgressData>("review")) || { reviewed_transactions: [] };
}

export async function writeReviewProgress(data: ReviewProgressData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeReviewProgress(data);
    return;
  }
  await writeState("review", data);
}

export async function readExclusions(): Promise<ExclusionsData> {
  if (!supabaseConfigured()) return local.readExclusions();
  const data = await readState<ExclusionsData>("exclusions");
  return {
    entries: data?.entries || [],
    restored_keys: data?.restored_keys || [],
    updated_at: data?.updated_at ?? null,
  };
}

export async function writeExclusions(data: ExclusionsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeExclusions(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("exclusions", data);
}

export async function readAdjustments(): Promise<AdjustmentsData> {
  if (!supabaseConfigured()) return local.readAdjustments();
  const data = await readState<AdjustmentsData>("adjustments");
  return {
    entries: data?.entries || [],
    updated_at: data?.updated_at ?? null,
  };
}

export async function writeAdjustments(data: AdjustmentsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeAdjustments(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("adjustments", data);
}

export async function readFixedCharges(): Promise<FixedChargesData> {
  if (!supabaseConfigured()) return local.readFixedCharges();
  const data = await readState<FixedChargesData>("fixed_charges");
  return { charges: data?.charges || [], updated_at: data?.updated_at ?? null };
}

export async function writeFixedCharges(data: FixedChargesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeFixedCharges(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("fixed_charges", data);
}

/** Notes on single charges (app_state id "charge_notes"). */
export async function readChargeNotes(): Promise<ChargeNotesData> {
  if (!supabaseConfigured()) return local.readChargeNotes();
  const data = await readState<ChargeNotesData>("charge_notes");
  return { entries: data?.entries || [], updated_at: data?.updated_at ?? null };
}

export async function writeChargeNotes(data: ChargeNotesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeChargeNotes(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("charge_notes", data);
}

/** Charges from a second card (app_state id "extra_charges"). */
export async function readExtraCharges(): Promise<ExtraChargesData> {
  if (!supabaseConfigured()) return local.readExtraCharges();
  const data = await readState<ExtraChargesData>("extra_charges");
  return { charges: data?.charges || [], updated_at: data?.updated_at ?? null };
}

export async function writeExtraCharges(data: ExtraChargesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeExtraCharges(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("extra_charges", data);
}

/** Trips (app_state id "trips"). */
export async function readTrips(): Promise<TripsData> {
  if (!supabaseConfigured()) return local.readTrips();
  const data = await readState<TripsData>("trips");
  return { trips: data?.trips || [], updated_at: data?.updated_at ?? null };
}

export async function writeTrips(data: TripsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeTrips(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("trips", data);
}

/** Trip photos (app_state id "trip_photos"): apart from the trips, so those stay quick to load. */
export async function readTripPhotos(): Promise<TripPhotosData> {
  if (!supabaseConfigured()) return local.readTripPhotos();
  const data = await readState<TripPhotosData>("trip_photos");
  return { photos: data?.photos || {}, updated_at: data?.updated_at ?? null };
}

export async function writeTripPhotos(data: TripPhotosData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeTripPhotos(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("trip_photos", data);
}

export async function readLivingBudget(): Promise<LivingBudgetData> {
  if (!supabaseConfigured()) return local.readLivingBudget();
  const data = await readState<LivingBudgetData>("living_budget");
  return {
    segments: data?.segments || [],
    month_topups: data?.month_topups || [],
    month_estimates: data?.month_estimates || [],
    updated_at: data?.updated_at ?? null,
  };
}

export async function writeLivingBudget(data: LivingBudgetData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeLivingBudget(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("living_budget", data);
}

export async function readFxFallback(): Promise<FxFallbackData> {
  if (!supabaseConfigured()) return local.readFxFallback();
  const data = await readCacheState<FxFallbackData>("fx_fallback");
  return { updated: data?.updated ?? "", rates: data?.rates ?? {} };
}

export async function writeFxFallback(data: FxFallbackData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeFxFallback(data);
    return;
  }
  await writeState("fx_fallback", data);
}

export async function readKaspaPriceCache(): Promise<KaspaPriceCache> {
  if (!supabaseConfigured()) return local.readKaspaPriceCache();
  const data = await readCacheState<KaspaPriceCache>("kaspa_price");
  return {
    updated_at: data?.updated_at ?? "",
    price_usdt: data?.price_usdt ?? 0,
    source: data?.source,
  };
}

export async function writeKaspaPriceCache(data: KaspaPriceCache): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeKaspaPriceCache(data);
    return;
  }
  await writeState("kaspa_price", data);
}

export async function readInvestments(): Promise<InvestmentsData> {
  if (!supabaseConfigured()) return local.readInvestments();
  return (await readState<InvestmentsData>("investments")) ?? {};
}

export async function writeInvestments(data: InvestmentsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeInvestments(data);
    return;
  }
  await writeState("investments", data);
}

export async function readFxcnPriceCache(): Promise<FxcnPriceCache> {
  if (!supabaseConfigured()) return local.readFxcnPriceCache();
  const data = await readCacheState<FxcnPriceCache>("fxcn_price");
  return {
    updated_at: data?.updated_at ?? "",
    nav_usd: data?.nav_usd ?? 0,
    source: data?.source,
  };
}

export async function writeFxcnPriceCache(data: FxcnPriceCache): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeFxcnPriceCache(data);
    return;
  }
  await writeState("fxcn_price", data);
}

export async function readUploadJobs(): Promise<local.UploadJobsData> {
  if (!supabaseConfigured()) return local.readUploadJobs();
  return { jobs: (await readState<local.UploadJobsData>("upload_jobs"))?.jobs || {} };
}

export async function writeUploadJobs(data: local.UploadJobsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeUploadJobs(data);
    return;
  }
  await writeState("upload_jobs", data);
}

export {
  discoverXlsxFiles,
  fileHash,
  saveUploadedXlsx,
} from "./local.js";

export async function readPaceSettings(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readPaceSettings();
  return (await readState<unknown>("pace_settings")) ?? null;
}

export async function writePaceSettings(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writePaceSettings(data);
    return;
  }
  await writeState("pace_settings", data);
}

/** Totoshka's guesses for merchants waiting in Review (app_state id "label_suggestions"). */
export async function readLabelSuggestions(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readLabelSuggestions();
  return (await readState<unknown>("label_suggestions")) ?? null;
}

export async function writeLabelSuggestions(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeLabelSuggestions(data);
    return;
  }
  await writeState("label_suggestions", data);
}

/** Regular charges switched off / amounts fixed under Budget (app_state id "regular_charges"). */
export async function readRegularCharges(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readRegularCharges();
  return (await readState<unknown>("regular_charges")) ?? null;
}

export async function writeRegularCharges(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeRegularCharges(data);
    return;
  }
  await writeState("regular_charges", data);
}

// ── Payslips: parsed data in app_state, original PDFs in a private storage bucket ─────────────

export async function readPayslips(): Promise<PayslipsData> {
  if (!supabaseConfigured()) return local.readPayslips();
  return (await readState<PayslipsData>("payslips")) || { payslips: {}, updated_at: null };
}

export async function writePayslips(data: PayslipsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writePayslips(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  await writeState("payslips", data);
}

const PAYSLIP_BUCKET = "payslips";
let bucketReady: Promise<void> | null = null;

function storageHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, ...extra };
}

/** The bucket is private: nothing in it is reachable without the service key. Created on first use. */
function ensurePayslipBucket(): Promise<void> {
  if (bucketReady) return bucketReady;
  const attempt = (async () => {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
      method: "POST",
      headers: storageHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ id: PAYSLIP_BUCKET, name: PAYSLIP_BUCKET, public: false }),
    });
    if (res.ok) return;
    const text = await res.text();
    if (res.status === 409 || /already exists|duplicate/i.test(text)) return;
    console.error(`Supabase bucket create failed (${res.status}):`, text.slice(0, 500));
    throw new Error(`Supabase bucket create failed (${res.status})`);
  })();
  bucketReady = attempt;
  // A failed attempt (refused, or no connection) is not remembered: the next upload tries again.
  attempt.catch(() => {
    if (bucketReady === attempt) bucketReady = null;
  });
  return attempt;
}

function safeKey(key: string): string {
  if (!/^[\w-]+\.pdf$/.test(key)) throw new Error("Invalid payslip file key");
  return key;
}

export async function savePayslipPdf(key: string, bytes: Buffer): Promise<void> {
  if (!supabaseConfigured()) return local.savePayslipPdf(key, bytes);
  await ensurePayslipBucket();
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
    method: "POST",
    headers: storageHeaders({ "Content-Type": "application/pdf", "x-upsert": "true" }),
    body: new Uint8Array(bytes),
  });
  if (!res.ok) await failed("file upload", res);
}

export async function readPayslipPdf(key: string): Promise<Buffer | null> {
  if (!supabaseConfigured()) return local.readPayslipPdf(key);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
    headers: storageHeaders(),
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Supabase file download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

export async function deletePayslipPdf(key: string): Promise<void> {
  if (!supabaseConfigured()) return local.deletePayslipPdf(key);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
    method: "DELETE",
    headers: storageHeaders(),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Supabase file delete failed (${res.status})`);
}
