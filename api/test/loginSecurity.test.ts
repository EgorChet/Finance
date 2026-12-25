/** Token signing without AUTH_SECRET, the sign-in limiter, and which address counts as the client. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import express from "express";
import { TRUSTED_PROXIES, clientKey } from "../src/middleware/clientIp.js";
import {
  LOGIN_MAX_FAILURES,
  LOGIN_MAX_FAILURES_TOTAL,
  LOGIN_WINDOW_MS,
  LoginLimiter,
} from "../src/middleware/loginLimiter.js";

/** Runs a line against auth.ts in a process with only these settings. */
function withEnv(env: Record<string, string>, code: string): { out: string; log: string } {
  const script = `const logs = []; console.warn = (...a) => logs.push(a.join(" "));
    const a = await import(${JSON.stringify(new URL("../src/auth.ts", import.meta.url).href)});
    const out = ${code};
    process.stdout.write(JSON.stringify({ out: String(out), log: logs.join("\\n") }));`;
  const raw = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
    env: { PATH: process.env.PATH, ...env },
    encoding: "utf-8",
  });
  return JSON.parse(raw);
}

function sign(secret: string): string {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 60_000, user: "egor" })).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

test("without AUTH_SECRET the old public key signs nothing, and tokens survive a restart", () => {
  const env = { AUTH_PASSWORD: "throwaway-one" };
  const forged = sign("finance-dev-secret-change-me");
  assert.equal(withEnv(env, `a.verifyToken("${forged}")`).out, "false");
  const { out: token, log } = withEnv(env, `a.createToken("julia")`);
  assert.match(log, /AUTH_SECRET is not set/);
  assert.ok(!log.includes("throwaway"), "the warning must not contain a password");
  assert.equal(withEnv(env, `a.verifyTokenDetails("${token}").userId`).out, "julia");
  assert.equal(withEnv(env, `a.verifyToken("${token}")`).out, "true");
  assert.equal(withEnv({ AUTH_PASSWORD: "throwaway-two" }, `a.verifyToken("${token}")`).out, "false");
});

test("with AUTH_SECRET nothing changes: tokens signed with it stay valid, no warning", () => {
  const r = withEnv({ AUTH_PASSWORD: "throwaway-one", AUTH_SECRET: "s3" }, `a.verifyToken("${sign("s3")}")`);
  assert.deepEqual(r, { out: "true", log: "" });
});

test("limiter: ten failures close the door for that client only, until the window ends", () => {
  const limiter = new LoginLimiter();
  for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
    assert.equal(limiter.retryAfter("a", 1000), 0);
    limiter.recordFailure("a", 1000);
  }
  assert.equal(limiter.retryAfter("a", 1000), LOGIN_WINDOW_MS / 1000);
  assert.equal(limiter.retryAfter("b", 1000), 0);
  assert.equal(limiter.retryAfter("a", 1000 + LOGIN_WINDOW_MS), 0);
});

test("limiter: a successful sign-in clears the count; many addresses still hit the shared cap", () => {
  const limiter = new LoginLimiter();
  for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i += 1) limiter.recordFailure("a", 0);
  limiter.recordSuccess("a");
  limiter.recordFailure("a", 0);
  assert.equal(limiter.retryAfter("a", 0), 0);
  for (let i = 0; i < LOGIN_MAX_FAILURES_TOTAL; i += 1) limiter.recordFailure(`ip${i}`, 0);
  assert.ok(limiter.retryAfter("new", 0) > 0);
  assert.equal(limiter.retryAfter("new", LOGIN_WINDOW_MS), 0);
});

test("client address: what the client writes into X-Forwarded-For is never used", async () => {
  const app = express();
  app.set("trust proxy", TRUSTED_PROXIES);
  app.get("/", (req, res) => void res.send(req.ip));
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    const ip = async (xff: string) =>
      (await fetch(`http://127.0.0.1:${port}/`, { headers: { "X-Forwarded-For": xff } })).text();
    assert.equal(await ip("1.1.1.1, 203.0.113.7"), "203.0.113.7"); // Render alone
    assert.equal(await ip("1.1.1.1, 203.0.113.7, 172.70.1.1, 10.0.0.4"), "203.0.113.7"); // Cloudflare and Render
  } finally {
    server.close();
  }
});

test("one IPv6 home is one client", () => {
  assert.equal(clientKey("2001:db8:1:2::5"), clientKey("2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd"));
  assert.notEqual(clientKey("2001:db8:1:2::5"), clientKey("2001:db8:1:3::5"));
  assert.equal(clientKey("::ffff:203.0.113.7"), "203.0.113.7");
});
