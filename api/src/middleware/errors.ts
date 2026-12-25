import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ANALYZER_WAKING_MESSAGE } from "../services/analyzerClient.js";

/** A problem with the request itself: the message is meant for the person using the app. */
export class BadRequestError extends Error {
  readonly status = 400;
}

/** Status and text for the client. Anything unexpected stays in the log, never in the answer. */
export function clientError(err: unknown): { status: number; error: string } {
  if (err instanceof BadRequestError) return { status: 400, error: err.message };
  if (err instanceof multer.MulterError) {
    return err.code === "LIMIT_FILE_SIZE"
      ? { status: 413, error: "File is too large" }
      : { status: 400, error: "Could not read the upload" };
  }
  const { status, type, message } = (err ?? {}) as { status?: unknown; type?: unknown; message?: unknown };
  if (type === "entity.too.large") return { status: 413, error: "Request is too large" };
  if (type === "entity.parse.failed") return { status: 400, error: "Invalid JSON" };
  if (typeof status === "number" && status >= 400 && status < 500) return { status, error: "Bad request" };
  // Thrown by the multipart parser under multer, as plain errors.
  if (typeof message === "string" && /^(Multipart: |Unexpected end of (form|multipart)|Malformed part header)/.test(message)) {
    return { status: 400, error: "Could not read the upload" };
  }
  // The analyzer is asleep (e.g. on Sync): say so, trying again helps.
  if (typeof message === "string" && /^Analyzer (unreachable|not ready)/.test(message)) {
    return { status: 503, error: ANALYZER_WAKING_MESSAGE };
  }
  return { status: 500, error: "Server error. Try again in a minute." };
}

/** Last in the chain. Without it Express answers with an HTML page that can include a stack trace. */
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  const { status, error } = clientError(err);
  if (status >= 500) console.error(`${req.method} ${req.path} failed:`, err);
  if (res.headersSent) {
    next(err);
    return;
  }
  res.status(status).json({ error });
}
