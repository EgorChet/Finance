import path from "path";
import { ANALYZER_WAKING_MESSAGE, analyzeFileBuffer, isAnalyzerConnectivityError } from "./analyzerClient.js";
import {
  finalizeStatementByKey,
  findStatementByHash,
  normalizeProvisionalChargesAsync,
  promoteStatementToFinal,
  rememberReport,
  removeStatementByKeyIfHash,
} from "./reportService.js";
import { getFinalizeVersion } from "./finalizeVersion.js";
import { fileHash, readRules, saveUploadedXlsx, updateStatements } from "../storage/index.js";

/** Far above any real export (well under 1 MB): only stops a huge file from filling the memory. */
export const MAX_STATEMENT_BYTES = 25 * 1024 * 1024;

export type StatementType = "partial" | "final";

export type StatementUploadResult =
  | { skipped: true; reason: "unchanged" }
  | {
      key: string;
      provisional: boolean;
      upgraded?: boolean;
      report: import("../types.js").SpendingReport;
    };

export function sanitizeUploadFilename(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ]+/g, "").trim() || "upload.xlsx";
  return base.toLowerCase().endsWith(".xlsx") ? base : `${base}.xlsx`;
}

export function parseStatementType(raw: unknown): StatementType | null {
  const value = String(raw || "").toLowerCase().trim();
  if (value === "partial" || value === "final") return value;
  return null;
}

/** Analyze + store a Leumi .xlsx buffer. Shared by interactive upload and Drive ingest. */
export async function ingestStatementBuffer(
  buffer: Buffer,
  originalName: string,
  statementType: StatementType,
  autoTranslate = true,
): Promise<StatementUploadResult> {
  const provisional = statementType === "partial";
  const filename = sanitizeUploadFilename(originalName || "upload.xlsx");
  const hash = fileHash(buffer);

  if (!provisional) {
    const known = await updateStatements<StatementUploadResult | null>(async (data) => {
      const existing = findStatementByHash(data, hash);
      if (!existing) return { save: false, result: null };
      if (existing.entry.provisional !== true) {
        return { save: false, result: { skipped: true, reason: "unchanged" } };
      }
      promoteStatementToFinal(existing.entry);
      await finalizeStatementByKey(data, existing.key, await readRules(), await getFinalizeVersion());
      return {
        save: true,
        result: {
          key: existing.key,
          provisional: false,
          upgraded: true,
          report: data.statements[existing.key]!.report,
        },
      };
    });
    if (known) return known;
  }

  // The analyzer can take minutes: it runs before the statements are read for the change.
  const report = await analyzeFileBuffer(buffer, filename, autoTranslate);
  const storedReport = provisional ? await normalizeProvisionalChargesAsync(report) : report;
  const savedPath = await saveUploadedXlsx(filename, buffer);
  return updateStatements(async (data) => {
    const key = rememberReport(data, storedReport, savedPath, filename, hash, provisional);
    if (key !== "unknown") {
      removeStatementByKeyIfHash(data, "unknown", hash);
    }
    await finalizeStatementByKey(data, key, await readRules(), await getFinalizeVersion());
    return { save: true, result: { key, provisional, report: data.statements[key]!.report } };
  });
}

export function uploadErrorResponse(error: unknown): { status: number; error: string } {
  const message = error instanceof Error ? error.message : String(error);
  const waking = isAnalyzerConnectivityError(message);
  return {
    status: waking ? 503 : 500,
    error:
      waking && !message.startsWith("Analyzer error")
        ? ANALYZER_WAKING_MESSAGE
        : message,
  };
}
