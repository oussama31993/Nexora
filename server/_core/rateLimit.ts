import type { NextFunction, Request, RequestHandler, Response } from "express";

export type RateLimiterOptions = {
  windowMs: number;
  max: number;
  /** Which requests are counted (default: all). */
  match?: (req: Request) => boolean;
  key?: (req: Request) => string;
  message?: string;
  maxKeys?: number;
};

export type RateLimiter = RequestHandler & { reset: () => void; stop: () => void };

/**
 * Fixed-window, in-memory limiter. It is per process: behind several instances, use a shared store.
 * The client key defaults to `req.ip`, which is only reliable when Express `trust proxy` is configured.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { windowMs, max, match, key = req => req.ip ?? "unknown", message = "Trop de requêtes. Réessayez plus tard.", maxKeys = 50_000 } = options;
  const hits = new Map<string, { count: number; resetAt: number }>();

  const sweep = (now: number) => {
    for (const [entryKey, entry] of hits) if (entry.resetAt <= now) hits.delete(entryKey);
  };
  const timer = setInterval(() => sweep(Date.now()), Math.min(windowMs, 60_000));
  timer.unref();

  const middleware = ((req: Request, res: Response, next: NextFunction) => {
    if (match && !match(req)) return next();
    const now = Date.now();
    const clientKey = key(req);
    let entry = hits.get(clientKey);
    if (!entry || entry.resetAt <= now) {
      if (hits.size >= maxKeys) {
        sweep(now);
        if (hits.size >= maxKeys) hits.delete(hits.keys().next().value as string);
      }
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(clientKey, entry);
    }
    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil((entry.resetAt - now) / 1000)));
    if (entry.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ error: message });
      return;
    }
    next();
  }) as RateLimiter;
  middleware.reset = () => hits.clear();
  middleware.stop = () => clearInterval(timer);
  return middleware;
}

/** tRPC puts the procedure name in the path; batched calls join names with commas. */
export function isTrpcProcedure(req: Request, ...names: string[]): boolean {
  if (!req.path.startsWith("/api/trpc")) return false;
  const procedures = req.path.slice("/api/trpc/".length).split(",");
  return procedures.some(procedure => names.includes(procedure));
}
