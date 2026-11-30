import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter, isTrpcProcedure } from "./rateLimit";
import { buildCsp, securityHeaders } from "./security";
import { UserFacingError, isDuplicateEntryError, isMissingTableError, publicErrorMessage } from "./userError";

const servers: Server[] = [];
async function listen(app: express.Express) {
  const server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))));
});

describe("rate limiter", () => {
  it("answers 429 with Retry-After once the window budget is spent, then recovers", async () => {
    const limiter = createRateLimiter({ windowMs: 200, max: 3 });
    const app = express(); app.use(limiter); app.get("/", (_req, res) => res.json({ ok: true }));
    const base = await listen(app);
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await fetch(base)).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    const blocked = await fetch(base);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    expect(blocked.headers.get("ratelimit-remaining")).toBe("0");
    await new Promise(resolve => setTimeout(resolve, 250));
    expect((await fetch(base)).status).toBe(200);
    limiter.stop();
  });

  it("only counts matching requests and keys clients separately", async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, match: req => req.method === "POST", key: req => String(req.headers["x-client"]) });
    const app = express(); app.use(limiter); app.all("/", (_req, res) => res.json({ ok: true }));
    const base = await listen(app);
    expect((await fetch(base, { headers: { "x-client": "a" } })).status).toBe(200);
    expect((await fetch(base, { headers: { "x-client": "a" } })).status).toBe(200);
    expect((await fetch(base, { method: "POST", headers: { "x-client": "a" } })).status).toBe(200);
    expect((await fetch(base, { method: "POST", headers: { "x-client": "a" } })).status).toBe(429);
    expect((await fetch(base, { method: "POST", headers: { "x-client": "b" } })).status).toBe(200);
    limiter.stop();
  });

  it("recognizes batched tRPC procedure names", () => {
    const req = (path: string) => ({ path }) as never;
    expect(isTrpcProcedure(req("/api/trpc/auth.localLogin"), "auth.localLogin")).toBe(true);
    expect(isTrpcProcedure(req("/api/trpc/auth.me,auth.localLogin"), "auth.localLogin")).toBe(true);
    expect(isTrpcProcedure(req("/api/trpc/auth.me"), "auth.localLogin")).toBe(false);
    expect(isTrpcProcedure(req("/other/auth.localLogin"), "auth.localLogin")).toBe(false);
  });
});

describe("security headers and body limit", () => {
  it("sets hardening headers; CSP and HSTS only in production, report-only unless enforced", async () => {
    const make = async (options: Parameters<typeof securityHeaders>[0]) => {
      const app = express(); app.use(securityHeaders(options)); app.get("/", (_req, res) => res.send("ok"));
      return fetch(await listen(app));
    };
    const dev = await make({ production: false });
    expect(dev.headers.get("x-content-type-options")).toBe("nosniff");
    expect(dev.headers.get("content-security-policy-report-only")).toBeNull();
    expect(dev.headers.get("strict-transport-security")).toBeNull();

    const prod = await make({ production: true });
    expect(prod.headers.get("strict-transport-security")).toContain("max-age=");
    expect(prod.headers.get("content-security-policy-report-only")).toContain("script-src 'self'");
    expect(prod.headers.get("content-security-policy")).toBeNull();

    const enforced = await make({ production: true, enforceCsp: true, frameAncestors: "https://app.example" });
    expect(enforced.headers.get("content-security-policy")).toContain("frame-ancestors https://app.example");
    expect(buildCsp()).not.toContain("frame-ancestors");
  });

  it("rejects oversized JSON with a short 413 answer", async () => {
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.post("/", (_req, res) => res.json({ ok: true }));
    app.use((error: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(error.status ?? 500).json({ error: error.status === 413 ? "Payload too large" : "Bad request" });
    });
    const base = await listen(app);
    const big = JSON.stringify({ blob: "x".repeat(1_200_000) });
    const response = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: big });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "Payload too large" });
  });
});

describe("client-safe errors", () => {
  it("forwards only deliberately user-facing messages", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(publicErrorMessage(new UserFacingError("Stock insuffisant pour Riz"), "fallback")).toBe("Stock insuffisant pour Riz");
    expect(publicErrorMessage(new Error("Failed query: select * from users where password = ..."), "Impossible d’enregistrer la vente.")).toBe("Impossible d’enregistrer la vente.");
    expect(publicErrorMessage("weird", "fallback")).toBe("fallback");
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("detects MySQL error codes even when the driver error is wrapped", () => {
    expect(isDuplicateEntryError({ code: "ER_DUP_ENTRY" })).toBe(true);
    expect(isDuplicateEntryError(Object.assign(new Error("Failed query"), { cause: { code: "ER_DUP_ENTRY" } }))).toBe(true);
    expect(isDuplicateEntryError(new Error("other"))).toBe(false);
    expect(isMissingTableError({ cause: { code: "ER_NO_SUCH_TABLE" } })).toBe(true);
    expect(isMissingTableError(null)).toBe(false);
  });
});
