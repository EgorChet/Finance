import compression from "compression";
import cors from "cors";
import express from "express";
import { warmAnalyzer, normalizeAnalyzerUrl, analyzerUsesPublicUrl } from "./services/analyzerClient.js";
import { requireAuth, requireIngestKey } from "./auth.js";
import { requireAuthOrAssistant } from "./assistantAuth.js";
import authRoutes from "./routes/auth.js";
import demoRoutes from "./routes/demo.js";
import ingestRoutes from "./routes/ingest.js";
import apiRoutes from "./routes/index.js";
import { TRUSTED_PROXIES } from "./middleware/clientIp.js";
import { errorHandler } from "./middleware/errors.js";

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);

function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  if (!allowedOrigins.length) return true;
  const normalized = origin.replace(/\/$/, "");
  return allowedOrigins.includes(normalized);
}

/** The whole API, without listening: index.ts starts it, tests mount it on a free port. */
export const app = express();
app.set("trust proxy", TRUSTED_PROXIES);
app.use(
  cors({
    origin(origin, callback) {
      callback(null, originAllowed(origin));
    },
  }),
);
// gzip JSON: the home bundle is ~700 KB raw, ~35 KB compressed.
app.use(compression());

/**
 * JSON bodies are read per area. Before login only small ones, so a stranger cannot make the server
 * hold large bodies. The largest real ones are the saved merchant rules and review progress (well under
 * 1 MB); files come as multipart uploads, not as JSON.
 */
const smallJson = express.json({ limit: "100kb" });
const householdJson = express.json({ limit: "10mb" });

app.get("/health", async (req, res) => {
  const deep = req.query.deep === "1" || req.query.deep === "true";
  if (!deep) {
    res.json({ status: "ok" });
    return;
  }
  // Brief check only — full cold-start waits belong on /api/ingest/wake + client retries.
  const analyzer = await warmAnalyzer({ maxAttempts: 2 });
  res.json({
    status: "ok",
    analyzer,
    analyzer_url: normalizeAnalyzerUrl(process.env.ANALYZER_URL),
    analyzer_env_set: !!process.env.ANALYZER_URL?.trim(),
    analyzer_uses_public_url: analyzerUsesPublicUrl(),
  });
});

app.use("/api/auth", smallJson, authRoutes);
app.use("/api/demo", smallJson, demoRoutes);
/** Drive / Apps Script machine ingest — X-Ingest-Key, not household Bearer token. */
app.use("/api/ingest", requireIngestKey, ingestRoutes);

/** Totoshka hourly trigger. POST starts the job and returns its id. GET polls that id. */

/** Egor's phone button. Not on the assistant allowlist. */

/** Household Bearer token, or X-Assistant-Key for the Telegram assistant (route allowlist). */
app.use("/api", requireAuthOrAssistant, householdJson, apiRoutes);

app.use(errorHandler);
