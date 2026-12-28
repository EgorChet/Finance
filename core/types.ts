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
  original_currency?: string | null;
  charge_estimated?: boolean;
  reimbursement?: number;
  effective_amount?: number;
  reimbursement_note?: string;
  /** Category picked for this one charge (e.g. a BIT transfer); category_en already holds it. */
  category_override?: string;
  /** Category before the per-charge override, so removing it can restore it. */
  category_original?: string;
  /** A name you gave the charges of a regular bill (e.g. the BIT transfers to your barber); shown instead of the bank's. */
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

export interface SpendingReport {
  metadata: Record<string, unknown>;
  total_spent: number;
  transaction_count: number;
  date_range: [string, string];
  by_category: CategorySummary[];
  top_merchants: unknown[];
  unknown_merchants: string[];
  transactions: Transaction[];
}

export interface MonthItem {
  key: string;
  label: string;
  billing_date: string;
  /** Live billing cycle — pace tracking. */
  inProgress?: boolean;
  /** Cycle ended; waiting for statement upload. */
  pendingStatement?: boolean;
  /** Mid-cycle snapshot upload for this billing period. */
  partial?: boolean;
  /** When this statement was last saved on the server (ISO). */
  saved_at?: string;
  /** Partial tab for the live open cycle (single-tab UX). */
  isCurrentCycle?: boolean;
}

export interface MerchantRule {
  english: string;
  category?: string | null;
}

export type MerchantRules = Record<string, MerchantRule>;

export interface ReviewQueueItem {
  key: string;
  transaction: Transaction;
  display_english: string;
  occurrence_count: number;
}

export interface MerchantRow {
  Hebrew: string;
  English: string;
  Category: string;
}

export interface ExcludedItem {
  key: string;
  note?: string;
  added_at?: string;
  source?: "builtin" | "user";
  date?: string;
  merchant_he?: string;
  merchant_en?: string;
  amount?: number;
  can_restore: boolean;
}

export interface AdjustmentItem {
  key: string;
  reimbursement: number;
  category?: string;
  note?: string;
  added_at?: string;
  date?: string;
  merchant_he?: string;
  merchant_en?: string;
  amount?: number;
  effective_amount?: number;
  can_remove: boolean;
}

export type HouseholdUserId = "egor" | "julia";
