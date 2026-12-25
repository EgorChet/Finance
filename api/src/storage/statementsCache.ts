import type { StatementsData } from "../types.js";

let cached: StatementsData | null = null;
let cachedAt = 0;
let generation = 0;

const TTL_MS = Number(process.env.STATEMENTS_CACHE_TTL_MS || 20_000);

export function invalidateStatementsCache(): void {
  cached = null;
  cachedAt = 0;
  generation += 1;
}

export async function readStatementsWithCache(
  readFn: () => Promise<StatementsData>,
): Promise<StatementsData> {
  const now = Date.now();
  if (cached && now - cachedAt < TTL_MS) return cached;
  const startedIn = generation;
  const data = await readFn();
  // Changed while it was being read: this copy may be the old one, so it is not kept.
  if (startedIn === generation) {
    cached = data;
    cachedAt = now;
  }
  return data;
}
