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

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || "";

export function supabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

async function supabaseFetch(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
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

export async function readStatements(): Promise<StatementsData> {
  if (!supabaseConfigured()) return local.readStatements();
  const res = await supabaseFetch("app_state?id=eq.statements&select=data");
  if (!res.ok) return { statements: {}, updated_at: null };
  const rows = (await res.json()) as { data: StatementsData }[];
  return rows[0]?.data || { statements: {}, updated_at: null };
}

export async function writeStatements(data: StatementsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeStatements(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "statements", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readRules(): Promise<MerchantRules> {
  if (!supabaseConfigured()) return local.readRules();
  const res = await supabaseFetch("app_state?id=eq.rules&select=data");
  if (!res.ok) return {};
  const rows = (await res.json()) as { data: MerchantRules }[];
  return rows[0]?.data || {};
}

export async function writeRules(rules: MerchantRules): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeRules(rules);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "rules", data: rules }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readReviewProgress(): Promise<ReviewProgressData> {
  if (!supabaseConfigured()) return local.readReviewProgress();
  const res = await supabaseFetch("app_state?id=eq.review&select=data");
  if (!res.ok) return { reviewed_transactions: [] };
  const rows = (await res.json()) as { data: ReviewProgressData }[];
  return rows[0]?.data || { reviewed_transactions: [] };
}

export async function writeReviewProgress(data: ReviewProgressData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeReviewProgress(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "review", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readExclusions(): Promise<ExclusionsData> {
  if (!supabaseConfigured()) return local.readExclusions();
  const res = await supabaseFetch("app_state?id=eq.exclusions&select=data");
  if (!res.ok) return { entries: [], restored_keys: [], updated_at: null };
  const rows = (await res.json()) as { data: ExclusionsData }[];
  const data = rows[0]?.data;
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
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "exclusions", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readAdjustments(): Promise<AdjustmentsData> {
  if (!supabaseConfigured()) return local.readAdjustments();
  const res = await supabaseFetch("app_state?id=eq.adjustments&select=data");
  if (!res.ok) return { entries: [], updated_at: null };
  const rows = (await res.json()) as { data: AdjustmentsData }[];
  const data = rows[0]?.data;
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
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "adjustments", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readFixedCharges(): Promise<FixedChargesData> {
  if (!supabaseConfigured()) return local.readFixedCharges();
  const res = await supabaseFetch("app_state?id=eq.fixed_charges&select=data");
  if (!res.ok) return { charges: [], updated_at: null };
  const rows = (await res.json()) as { data: FixedChargesData }[];
  const data = rows[0]?.data;
  return { charges: data?.charges || [], updated_at: data?.updated_at ?? null };
}

export async function writeFixedCharges(data: FixedChargesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeFixedCharges(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "fixed_charges", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

/** Notes on single charges (app_state id "charge_notes"). A failed read throws, so a write never wipes the list. */
export async function readChargeNotes(): Promise<ChargeNotesData> {
  if (!supabaseConfigured()) return local.readChargeNotes();
  const res = await supabaseFetch("app_state?id=eq.charge_notes&select=data");
  if (!res.ok) throw new Error(`Supabase read failed (${res.status})`);
  const rows = (await res.json()) as { data: ChargeNotesData }[];
  const data = rows[0]?.data;
  return { entries: data?.entries || [], updated_at: data?.updated_at ?? null };
}

export async function writeChargeNotes(data: ChargeNotesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeChargeNotes(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "charge_notes", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

/** Charges from a second card (app_state id "extra_charges"). A failed read throws, so a write never wipes the list. */
export async function readExtraCharges(): Promise<ExtraChargesData> {
  if (!supabaseConfigured()) return local.readExtraCharges();
  const res = await supabaseFetch("app_state?id=eq.extra_charges&select=data");
  if (!res.ok) throw new Error(`Supabase read failed (${res.status})`);
  const rows = (await res.json()) as { data: ExtraChargesData }[];
  const data = rows[0]?.data;
  return { charges: data?.charges || [], updated_at: data?.updated_at ?? null };
}

export async function writeExtraCharges(data: ExtraChargesData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeExtraCharges(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "extra_charges", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

/** Trips (app_state id "trips"). A failed read throws, so a write never wipes the list. */
export async function readTrips(): Promise<TripsData> {
  if (!supabaseConfigured()) return local.readTrips();
  const res = await supabaseFetch("app_state?id=eq.trips&select=data");
  if (!res.ok) throw new Error(`Supabase read failed (${res.status})`);
  const rows = (await res.json()) as { data: TripsData }[];
  const data = rows[0]?.data;
  return { trips: data?.trips || [], updated_at: data?.updated_at ?? null };
}

export async function writeTrips(data: TripsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeTrips(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "trips", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readLivingBudget(): Promise<LivingBudgetData> {
  if (!supabaseConfigured()) return local.readLivingBudget();
  const res = await supabaseFetch("app_state?id=eq.living_budget&select=data");
  if (!res.ok) return { segments: [], month_topups: [], updated_at: null };
  const rows = (await res.json()) as { data: LivingBudgetData }[];
  const data = rows[0]?.data;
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
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "living_budget", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readFxFallback(): Promise<FxFallbackData> {
  if (!supabaseConfigured()) return local.readFxFallback();
  const res = await supabaseFetch("app_state?id=eq.fx_fallback&select=data");
  if (!res.ok) return { updated: "", rates: {} };
  const rows = (await res.json()) as { data: FxFallbackData }[];
  const data = rows[0]?.data;
  return { updated: data?.updated ?? "", rates: data?.rates ?? {} };
}

export async function writeFxFallback(data: FxFallbackData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeFxFallback(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "fx_fallback", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readKaspaPriceCache(): Promise<KaspaPriceCache> {
  if (!supabaseConfigured()) return local.readKaspaPriceCache();
  const res = await supabaseFetch("app_state?id=eq.kaspa_price&select=data");
  if (!res.ok) return { updated_at: "", price_usdt: 0 };
  const rows = (await res.json()) as { data: KaspaPriceCache }[];
  const data = rows[0]?.data;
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
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "kaspa_price", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readInvestments(): Promise<InvestmentsData> {
  if (!supabaseConfigured()) return local.readInvestments();
  const res = await supabaseFetch("app_state?id=eq.investments&select=data");
  if (!res.ok) return {};
  const rows = (await res.json()) as { data: InvestmentsData }[];
  return rows[0]?.data ?? {};
}

export async function writeInvestments(data: InvestmentsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeInvestments(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "investments", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readFxcnPriceCache(): Promise<FxcnPriceCache> {
  if (!supabaseConfigured()) return local.readFxcnPriceCache();
  const res = await supabaseFetch("app_state?id=eq.fxcn_price&select=data");
  if (!res.ok) return { updated_at: "", nav_usd: 0 };
  const rows = (await res.json()) as { data: FxcnPriceCache }[];
  const data = rows[0]?.data;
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
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "fxcn_price", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export async function readUploadJobs(): Promise<local.UploadJobsData> {
  if (!supabaseConfigured()) return local.readUploadJobs();
  const res = await supabaseFetch("app_state?id=eq.upload_jobs&select=data");
  if (!res.ok) return { jobs: {} };
  const rows = (await res.json()) as { data: local.UploadJobsData }[];
  return { jobs: rows[0]?.data?.jobs || {} };
}

export async function writeUploadJobs(data: local.UploadJobsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeUploadJobs(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "upload_jobs", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

export {
  discoverXlsxFiles,
  fileHash,
  saveUploadedXlsx,
} from "./local.js";

export async function readPaceSettings(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readPaceSettings();
  const res = await supabaseFetch("app_state?id=eq.pace_settings&select=data");
  if (!res.ok) return null;
  const rows = (await res.json()) as { data: unknown }[];
  return rows[0]?.data ?? null;
}

export async function writePaceSettings(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writePaceSettings(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "pace_settings", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

/** Totoshka's guesses for merchants waiting in Review (app_state id "label_suggestions"). */
export async function readLabelSuggestions(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readLabelSuggestions();
  const res = await supabaseFetch("app_state?id=eq.label_suggestions&select=data");
  if (!res.ok) return null;
  const rows = (await res.json()) as { data: unknown }[];
  return rows[0]?.data ?? null;
}

export async function writeLabelSuggestions(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeLabelSuggestions(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "label_suggestions", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

/** Regular charges switched off / amounts fixed under Budget (app_state id "regular_charges"). */
export async function readRegularCharges(): Promise<unknown> {
  if (!supabaseConfigured()) return local.readRegularCharges();
  const res = await supabaseFetch("app_state?id=eq.regular_charges&select=data");
  if (!res.ok) return null;
  const rows = (await res.json()) as { data: unknown }[];
  return rows[0]?.data ?? null;
}

export async function writeRegularCharges(data: Record<string, unknown>): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writeRegularCharges(data);
    return;
  }
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "regular_charges", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

// ── Payslips: parsed data in app_state, original PDFs in a private storage bucket ─────────────

export async function readPayslips(): Promise<PayslipsData> {
  if (!supabaseConfigured()) return local.readPayslips();
  const res = await supabaseFetch("app_state?id=eq.payslips&select=data");
  if (!res.ok) throw new Error(`Supabase read failed (${res.status})`);
  const rows = (await res.json()) as { data: PayslipsData }[];
  return rows[0]?.data || { payslips: {}, updated_at: null };
}

export async function writePayslips(data: PayslipsData): Promise<void> {
  if (!supabaseConfigured()) {
    await local.writePayslips(data);
    return;
  }
  data.updated_at = new Date().toISOString();
  const res = await supabaseFetch("app_state", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: "payslips", data }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase write failed (${res.status}): ${text}`);
  }
}

const PAYSLIP_BUCKET = "payslips";
let bucketReady: Promise<void> | null = null;

function storageHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, ...extra };
}

/** The bucket is private: nothing in it is reachable without the service key. Created on first use. */
function ensurePayslipBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: storageHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ id: PAYSLIP_BUCKET, name: PAYSLIP_BUCKET, public: false }),
    });
    if (res.ok) return;
    const text = await res.text();
    if (res.status === 409 || /already exists|duplicate/i.test(text)) return;
    bucketReady = null;
    throw new Error(`Supabase bucket create failed (${res.status}): ${text}`);
  })();
  return bucketReady;
}

function safeKey(key: string): string {
  if (!/^[\w-]+\.pdf$/.test(key)) throw new Error("Invalid payslip file key");
  return key;
}

export async function savePayslipPdf(key: string, bytes: Buffer): Promise<void> {
  if (!supabaseConfigured()) return local.savePayslipPdf(key, bytes);
  await ensurePayslipBucket();
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    method: "POST",
    headers: storageHeaders({ "Content-Type": "application/pdf", "x-upsert": "true" }),
    body: new Uint8Array(bytes),
  });
  if (!res.ok) throw new Error(`Supabase file upload failed (${res.status}): ${await res.text()}`);
}

export async function readPayslipPdf(key: string): Promise<Buffer | null> {
  if (!supabaseConfigured()) return local.readPayslipPdf(key);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    headers: storageHeaders(),
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Supabase file download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

export async function deletePayslipPdf(key: string): Promise<void> {
  if (!supabaseConfigured()) return local.deletePayslipPdf(key);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${PAYSLIP_BUCKET}/${safeKey(key)}`, {
    method: "DELETE",
    headers: storageHeaders(),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Supabase file delete failed (${res.status})`);
}
