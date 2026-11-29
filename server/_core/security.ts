import type { NextFunction, Request, Response } from "express";

export type SecurityHeaderOptions = {
  production: boolean;
  /** Space-separated CSP `frame-ancestors` sources. Unset = no framing restriction (embedded previews keep working). */
  frameAncestors?: string;
  /** Enforce the CSP instead of report-only. */
  enforceCsp?: boolean;
};

export function buildCsp(frameAncestors?: string): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  if (frameAncestors?.trim()) directives.push(`frame-ancestors ${frameAncestors.trim()}`);
  return directives.join("; ");
}

export function securityHeaders(options: SecurityHeaderOptions) {
  const csp = buildCsp(options.frameAncestors);
  const cspHeader = options.enforceCsp ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), geolocation=(), payment=()");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    if (options.production) {
      res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
      // Vite dev server needs inline scripts and websockets, so the CSP is production-only.
      res.setHeader(cspHeader, csp);
    }
    next();
  };
}
