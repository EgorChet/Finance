/** Small checks on request input. A bad value is the caller's mistake (400), not a crash. */
import type { Request } from "express";
import { BadRequestError } from "../middleware/errors.js";
import { transactionKey } from "../services/exclusions.js";
import type { MerchantRules, ReviewProgressData, Transaction } from "../types.js";

export function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** A whole number of at least 1 from a query value; `fallback` when it is missing or not a number. */
export function countParam(value: unknown, fallback: number): number {
  const n = Math.floor(Number(value ?? fallback));
  return Number.isFinite(n) ? Math.max(1, n) : fallback;
}

/** The charge a request is about: its key, or the charge itself ("date|merchant|amount"). */
export function chargeKey(body: { key?: unknown; transaction?: unknown }): string {
  const key = text(body.key);
  if (key) return key;
  const tx = body.transaction as Partial<Transaction> | null | undefined;
  if (tx && typeof tx.date === "string" && typeof tx.merchant_he === "string" && typeof tx.charge_amount === "number") {
    return transactionKey(tx as Transaction);
  }
  throw new BadRequestError("key or transaction required");
}

/**
 * For routes that replace a whole store: the body must really be a JSON object. A request without one
 * reads as {}, which would wipe the store.
 */
function jsonObject(req: Request): Record<string, unknown> {
  const body = req.body as unknown;
  if (!req.is("json") || !body || typeof body !== "object" || Array.isArray(body)) {
    throw new BadRequestError("JSON object required");
  }
  return body as Record<string, unknown>;
}

export function rulesBody(req: Request): MerchantRules {
  const body = jsonObject(req);
  for (const [hebrew, rule] of Object.entries(body)) {
    const english = (rule as { english?: unknown } | null)?.english;
    if (!rule || typeof rule !== "object" || (english != null && typeof english !== "string")) {
      throw new BadRequestError(`Invalid rule: ${hebrew.slice(0, 80)}`);
    }
  }
  return body as MerchantRules;
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

export function reviewProgressBody(req: Request): ReviewProgressData {
  const body = jsonObject(req);
  if (!isStringList(body.reviewed_transactions)) throw new BadRequestError("reviewed_transactions array required");
  if (body.reviewed_merchants != null && !isStringList(body.reviewed_merchants)) {
    throw new BadRequestError("reviewed_merchants must be an array");
  }
  return body as unknown as ReviewProgressData;
}

export function settingsBody(req: Request): Record<string, unknown> {
  return jsonObject(req);
}

/** Runs a check that expects well-formed entries: a missing or mistyped field is a bad request, not a crash. */
export function checkEntries(check: () => string | null, message: string): void {
  let problem: string | null;
  try {
    problem = check();
  } catch {
    problem = message;
  }
  if (problem) throw new BadRequestError(problem);
}
