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

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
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
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
