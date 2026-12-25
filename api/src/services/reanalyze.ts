/** Re-label every stored statement with the saved rules through the analyzer. */
import { readRules, updateStatements } from "../storage/index.js";
import type { StatementEntry, StatementsData } from "../types.js";
import { withLock } from "../utils/locks.js";
import { reanalyzeAll } from "./analyzerClient.js";

/** What tells one version of a statement from another: its file and its rows. */
function fingerprint(entry: StatementEntry): string {
  return JSON.stringify([entry.file_hash, entry.saved_at, entry.provisional === true, entry.report.transactions]);
}

/**
 * Take the analyzer's result only for statements that are still what was sent. One that was uploaded,
 * relabelled or deleted meanwhile stays as it is (uploads and relabelling apply the latest rules themselves).
 */
export function mergeReanalyzed(
  current: StatementsData,
  sent: Map<string, string>,
  result: StatementsData["statements"],
): number {
  let merged = 0;
  for (const [key, entry] of Object.entries(result)) {
    const now = current.statements[key];
    if (!now || sent.get(key) !== fingerprint(now)) continue;
    current.statements[key] = entry;
    merged += 1;
  }
  return merged;
}

export function fingerprints(data: StatementsData): Map<string, string> {
  return new Map(Object.entries(data.statements).map(([key, entry]) => [key, fingerprint(entry)]));
}

const waiting = new Map<boolean, Promise<number>>();

/**
 * One run at a time, so a slow older run never lands on top of a newer one. A run reads the rules when
 * it starts, so calls made while one is still waiting share it (labelling many merchants in a row).
 * Returns the number of statements stored.
 */
export function reanalyzeStored(autoTranslate: boolean): Promise<number> {
  const queued = waiting.get(autoTranslate);
  if (queued) return queued;
  const run = withLock("reanalyze", async () => {
    waiting.delete(autoTranslate);
    const data = await updateStatements(async (d) => ({ save: false, result: d }));
    const sent = fingerprints(data);
    const result = await reanalyzeAll(data, await readRules(), autoTranslate);
    return updateStatements(async (current) => ({
      save: mergeReanalyzed(current, sent, result.statements) > 0,
      result: Object.keys(current.statements).length,
    }));
  });
  waiting.set(autoTranslate, run);
  return run;
}
