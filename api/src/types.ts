import type { Payslip } from "../../core/salary/payslip.js";

export interface Transaction {
  date: string;
  merchant_he: string;
  amount: number;
  charge_amount: number;
  transaction_type_he: string;
  category_he: string | null;
  notes: string | null;
  merchant_en: string;
  category_en: string;
  merchant_known: boolean;
  billing_month?: string | null;
  /** Original transaction currency when different from ILS. */
  original_currency?: string | null;
  /** True when charge_amount was estimated from FX rates (pending export). */
  charge_estimated?: boolean;
  /** Amount reimbursed by others — set at finalize from user adjustments. */
  reimbursement?: number;
  /** Net spend after reimbursement (charge_amount − reimbursement). */
  effective_amount?: number;
  /** Optional note for the reimbursement (e.g. "Friends paid back"). */
  reimbursement_note?: string;
  /** Category picked for this one charge (e.g. a BIT transfer); category_en already holds it. */
  category_override?: string;
  /** Category before the per-charge override, so removing it can restore it. */
  category_original?: string;
  /** A name given to the charges of a regular bill; shown instead of the bank's wording. */
  display_name?: string;
  /** Kind of travel spending inside Tourism (charges from a second card), see core/spending/tourism.ts. */
  subcategory_en?: string;
}

export interface CategorySummary {
  category_en: string;
  category_he: string | null;
  total: number;
  count: number;
  share_pct: number;
}

export interface MerchantSummary {
  merchant_en: string;
  merchant_he: string;
  category_en: string;
  total: number;
  count: number;
}

export interface SpendingReport {
  metadata: Record<string, unknown>;
  total_spent: number;
  transaction_count: number;
  date_range: [string, string];
  by_category: CategorySummary[];
  top_merchants: MerchantSummary[];
  unknown_merchants: string[];
  transactions: Transaction[];
}

export interface StatementSummary {
  total: number;
  transaction_count: number;
}

export interface StatementEntry {
  billing_key: string;
  month_label: string;
  source_file: string;
  source_path: string;
  file_hash: string;
  saved_at: string;
  /** Mid-cycle export — does not close the billing cycle until a final upload. */
  provisional?: boolean;
  report: SpendingReport;
  /** Hash of pipeline inputs when report was last finalized. */
  finalize_version?: string;
  /** Cached totals after finalize — used by /months without re-running pipeline. */
  summary?: StatementSummary;
}

export interface StatementsData {
  statements: Record<string, StatementEntry>;
  updated_at: string | null;
}

export interface MerchantRule {
  english: string;
  category?: string | null;
}

export type MerchantRules = Record<string, MerchantRule>;

export interface MonthCatalogItem {
  key: string;
  label: string;
  billing_date: string;
  /** True for mid-cycle snapshot uploads. */
  partial?: boolean;
  /** When this statement was last saved on the server (ISO). */
  saved_at?: string;
}

export interface ReviewProgressData {
  reviewed_transactions: string[];
  reviewed_merchants?: string[];
}

export interface ReviewQueueItem {
  key: string;
  transaction: Transaction;
  display_english: string;
  occurrence_count: number;
}

export interface ExcludedEntry {
  key: string;
  note?: string;
  added_at?: string;
  source?: "builtin" | "user";
}

export interface ExclusionsData {
  entries: ExcludedEntry[];
  /** Keys restored via UI — skips built-in defaults for that key. */
  restored_keys?: string[];
  updated_at?: string | null;
}

export interface ExcludedItemView extends ExcludedEntry {
  date?: string;
  merchant_he?: string;
  merchant_en?: string;
  amount?: number;
  can_restore: boolean;
}

export interface AdjustmentEntry {
  key: string;
  /** 0 when the entry only sets a category. */
  reimbursement: number;
  /** Category for this one charge, overriding the merchant rule. */
  category?: string;
  note?: string;
  added_at?: string;
}

export interface AdjustmentsData {
  entries: AdjustmentEntry[];
  updated_at?: string | null;
}

export interface AdjustmentItemView extends AdjustmentEntry {
  date?: string;
  merchant_he?: string;
  merchant_en?: string;
  amount?: number;
  effective_amount?: number;
  can_remove: boolean;
}

export type ChargeSchedule = "monthly" | "once";

export interface FixedCharge {
  id: string;
  name_en: string;
  name_he?: string;
  amount: number;
  category_en: string;
  from_month: string;
  through_month: string;
  /** Defaults to monthly for legacy entries. */
  schedule?: ChargeSchedule;
  /** Required for one-time charges — shown on this date in spending. */
  charge_date?: string;
}

export interface FixedChargesData {
  charges: FixedCharge[];
  updated_at?: string | null;
}

export interface LivingBudgetSegment {
  amount: number;
  from_month: string;
  through_month: string;
}

/** One-off extra cap for a single calendar month (added on top of the active period). */
export interface LivingBudgetMonthTopup {
  month: string;
  extra: number;
  note?: string;
}

export interface LivingBudgetMonthEstimate {
  month: string;
  amount: number;
}

export interface LivingBudgetData {
  segments: LivingBudgetSegment[];
  month_topups?: LivingBudgetMonthTopup[];
  /** What Egor expects to take home for a month before its payslip is uploaded. */
  month_estimates?: LivingBudgetMonthEstimate[];
  updated_at?: string | null;
}

export interface FxFallbackData {
  updated: string;
  rates: Record<string, number>;
}

export interface KaspaPriceCache {
  updated_at: string;
  price_usdt: number;
  source?: string;
}

/** What the owner put in, in USD. Private: stored in the database, never in the repository. */
export interface InvestmentsData {
  kaspa_usd?: number;
  fxcn_usd?: number;
}

export interface FxcnPriceCache {
  updated_at: string;
  nav_usd: number;
  source?: string;
}

export type HouseholdUserId = "egor" | "julia";

export type UploadJobStatus = "queued" | "waking" | "analyzing" | "done" | "error";

/** Persisted upload-job status (no file buffer). */
export type UploadJobPublic = {
  jobId: string;
  status: UploadJobStatus;
  message: string;
  filename: string;
  statement_type: "partial" | "final";
  created_at: string;
  updated_at: string;
  result?: unknown;
  error?: string;
};

export type UploadJobsData = {
  jobs: Record<string, UploadJobPublic>;
};

/** Parsed payslips by month ("2026-10"); the original PDFs live in file storage. */
export interface PayslipsData {
  payslips: Record<string, Payslip>;
  updated_at: string | null;
}
