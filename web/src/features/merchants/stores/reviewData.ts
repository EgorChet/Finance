import { defineStore } from "pinia";
import { ref } from "vue";
import { confirmReview, fetchReviewQueue, fetchRules } from "@/shared/api/client";
import { brandCategory, canonicalMerchantName } from "@/shared/utils/merchantNames";
import type { ReviewQueueItem } from "@/shared/types";
import type { CacheLoadOptions } from "@/shared/stores/createCachedStore";

export type ReviewQueueOptions = {
  includeReviewed: boolean;
  includeLabeled: boolean;
  onePerMerchant: boolean;
};

export type ReviewQueueBundle = Awaited<ReturnType<typeof fetchReviewQueue>>;

function reviewCacheKey(demo: boolean, token: string | undefined, opts: ReviewQueueOptions): string {
  return `${demo}:${token ?? ""}:${opts.includeReviewed}:${opts.includeLabeled}:${opts.onePerMerchant}`;
}

/**
 * The statement name without the parts that change every time: reference codes that mix
 * letters and digits ("Z525LT"), phone numbers and country tails. "GOOGLE*CLOUD Z525LT" and
 * "Google*cloud K19XQ2" both become "GOOGLE*CLOUD".
 */
export function merchantBase(name: string): string {
  return name
    .toUpperCase()
    .replace(/\+?\d[\d\s-]{6,}\d/g, " ")
    .split(/\s+/)
    .filter((w) => w && !(/[A-Z]/.test(w) && /\d/.test(w)) && !/^\d+$/.test(w))
    .join(" ")
    .replace(/\s+(US|IE|IL|GB|NL|LU|SG)$/, "")
    .trim();
}

/**
 * A new spelling of a brand you've already named ("APPLE.COM/BILL ITUNES.COM IE" after
 * "APPLE.COM/BILL") is saved straight away with the same name and category, so it never waits
 * in "To label". Only brands we're sure about (canonical names) and only when a saved one exists.
 */
async function autoNameKnownBrands(
  bundle: ReviewQueueBundle,
  demo: boolean,
  token: string | undefined,
): Promise<ReviewQueueBundle> {
  let rules: Record<string, { english: string; category?: string | null }>;
  try {
    rules = await fetchRules(demo, token);
  } catch {
    return bundle;
  }
  const byName = new Map<string, Map<string, number>>();
  for (const r of Object.values(rules)) {
    const name = r.english?.trim().toLowerCase();
    if (!name) continue;
    const cats = byName.get(name) ?? new Map<string, number>();
    if (r.category) cats.set(r.category, (cats.get(r.category) ?? 0) + 1);
    byName.set(name, cats);
  }
  // Saved names by their stable part, for stores whose statement name carries a changing code.
  const byBase = new Map<string, Map<string, { english: string; category?: string | null; n: number }>>();
  for (const [he, r] of Object.entries(rules)) {
    const base = merchantBase(he);
    if (!base || base === he.toUpperCase().trim() || !r.english?.trim()) continue;
    const names = byBase.get(base) ?? new Map();
    const cur = names.get(r.english) ?? { english: r.english, category: r.category, n: 0 };
    cur.n += 1;
    names.set(r.english, cur);
    byBase.set(base, names);
  }
  // Also the plain names themselves (the first saved spelling may have had no code).
  for (const [he, r] of Object.entries(rules)) {
    const base = merchantBase(he);
    if (!base || !r.english?.trim() || byBase.has(base)) continue;
    byBase.set(base, new Map([[r.english, { english: r.english, category: r.category, n: 1 }]]));
  }
  const done = new Set<string>();
  let reviewed = bundle.reviewed_count;
  for (const item of bundle.queue as ReviewQueueItem[]) {
    const he = item.transaction.merchant_he;
    if (done.has(he)) continue;
    let brand = canonicalMerchantName(he, item.transaction.merchant_en);
    let category: string | null | undefined;
    const cats = brand ? byName.get(brand.toLowerCase()) : undefined;
    if (brand && cats) {
      category = [...cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    } else if (brand && brandCategory(brand)) {
      // A brand we know for sure (Grok, Google Cloud, Apple…): its own name and usual category.
      const own = item.transaction.category_en;
      category = own && own !== "Uncategorized" ? own : brandCategory(brand);
    } else {
      // Same store, new reference code: reuse the name and category saved for it.
      const base = merchantBase(he);
      const saved = base.length >= 4 ? byBase.get(base) : undefined;
      const best = saved ? [...saved.values()].sort((a, b) => b.n - a.n)[0] : undefined;
      if (!best) continue;
      brand = best.english;
      category = best.category;
    }
    try {
      const res = await confirmReview(
        { hebrew: he, english: brand, category: category ?? undefined, mark_all_merchant: true, keys: [item.key] },
        token,
      );
      reviewed = res.reviewed_count;
      done.add(he);
    } catch {
      /* leave it in the queue */
    }
  }
  if (!done.size) return bundle;
  const queue = bundle.queue.filter((q) => !done.has(q.transaction.merchant_he));
  return { ...bundle, queue, total: queue.length, reviewed_count: reviewed };
}

export const useReviewDataStore = defineStore("reviewData", () => {
  const data = ref<ReviewQueueBundle | null>(null);
  const loading = ref(false);
  const refreshing = ref(false);

  let activeKey = "";
  let requestId = 0;

  function peek(demo: boolean, token: string | undefined, opts: ReviewQueueOptions): ReviewQueueBundle | null {
    const key = reviewCacheKey(demo, token, opts);
    if (data.value && activeKey === key) return data.value;
    return null;
  }

  /** The next load asks the server; the last known queue stays, so the "waiting" badges don't blink out. */
  function invalidate() {
    activeKey = "";
  }

  /** Named or marked done just now: it no longer waits. */
  function forget(hebrew: string) {
    if (!data.value) return;
    const queue = data.value.queue.filter((q) => q.transaction.merchant_he !== hebrew);
    data.value = { ...data.value, queue, total: queue.length };
  }

  async function load(
    demo: boolean,
    token: string | undefined,
    opts: ReviewQueueOptions,
    options: CacheLoadOptions = {},
  ): Promise<ReviewQueueBundle> {
    // Other filters (already named, already done) are for the open screen only: `data` is what waits for a name.
    if (opts.includeLabeled || opts.includeReviewed || !opts.onePerMerchant) return fetchReviewQueue(demo, opts, token);
    const key = reviewCacheKey(demo, token, opts);
    const cached = data.value && activeKey === key ? data.value : null;

    if (cached && !options.background && !options.force) {
      void load(demo, token, opts, { background: true });
      return cached;
    }

    const reqId = ++requestId;
    if (options.background) refreshing.value = true;
    else loading.value = true;

    try {
      let result = await fetchReviewQueue(demo, opts, token);
      if (result.queue.length) {
        result = await autoNameKnownBrands(result, demo, token);
      }
      if (reqId !== requestId) return data.value ?? result;
      data.value = result;
      activeKey = key;
      return result;
    } catch (e) {
      if (cached) return cached;
      throw e;
    } finally {
      if (reqId === requestId) {
        loading.value = false;
        refreshing.value = false;
      }
    }
  }

  return { data, loading, refreshing, peek, invalidate, forget, load };
});
