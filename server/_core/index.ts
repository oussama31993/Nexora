import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { randomBytes } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { COOKIE_NAME, CSRF_COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { getSessionCookieOptions } from "./cookies";
import { matchesCsrfToken } from "./csrf";
import { serveStatic, setupVite } from "./vite";
import { createRateLimiter, isTrpcProcedure } from "./rateLimit";
import { securityHeaders } from "./security";
import { ENV } from "./env";

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  // Behind the platform proxy `req.ip` must come from X-Forwarded-For; set TRUST_PROXY_HOPS=0 when exposed directly.
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "1");
  if (Number.isInteger(proxyHops) && proxyHops >= 0) app.set("trust proxy", proxyHops);
  app.use(securityHeaders({
    production: ENV.isProduction,
    frameAncestors: process.env.CSP_FRAME_ANCESTORS,
    enforceCsp: process.env.CSP_ENFORCE === "true",
  }));
  // Every API call is JSON; the old 50 MB limit let a single request exhaust memory.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "100kb", extended: true }));
  // Brute-force guard for credential endpoints (per client IP), on top of the per-account lockout.
  app.use(createRateLimiter({
    windowMs: 15 * 60_000, max: 20,
    match: req => req.method === "POST" && isTrpcProcedure(req, "auth.localLogin", "auth.changeInitialPassword"),
    message: "Trop de tentatives de connexion. Réessayez dans quelques minutes.",
  }));
  app.use("/api", createRateLimiter({ windowMs: 60_000, max: 600, message: "Trop de requêtes. Réessayez dans un instant." }));
  app.use((req, res, next) => {
    const cookies = parseCookieHeader(req.headers.cookie ?? "");
    if (req.method === "GET" && !cookies[CSRF_COOKIE_NAME]) {
      res.cookie(CSRF_COOKIE_NAME, randomBytes(32).toString("base64url"), {
        ...getSessionCookieOptions(req), httpOnly: false, maxAge: ONE_YEAR_MS,
      });
    }
    if (req.method === "POST" && req.path.startsWith("/api/trpc")) {
      const matches = matchesCsrfToken(cookies[CSRF_COOKIE_NAME], req.get("x-nexora-csrf"));
      const bearerOnly = !cookies[COOKIE_NAME] && req.get("authorization")?.startsWith("Bearer ");
      if (!matches && !bearerOnly) {
        res.status(403).json({ error: "CSRF verification failed" });
        return;
      }
    }
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError({ error, path }) {
        if (error.code === "INTERNAL_SERVER_ERROR") console.error(`[trpc] ${path ?? "?"} failed:`, error);
      },
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Body-parser failures (too large, malformed JSON) get a short JSON answer instead of a stack trace.
  app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(error);
    const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 500;
    if (status >= 500) console.error("[server] unhandled error:", error);
    res.status(status).json({ error: status === 413 ? "Payload too large" : status < 500 ? "Bad request" : "Internal server error" });
  });

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
