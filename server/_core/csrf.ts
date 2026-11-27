import { timingSafeEqual } from "node:crypto";

export function matchesCsrfToken(cookieToken: string | undefined, requestToken: string | undefined): boolean {
  if (!cookieToken || !requestToken) return false;
  const cookie = Buffer.from(cookieToken);
  const request = Buffer.from(requestToken);
  return cookie.length === request.length && timingSafeEqual(cookie, request);
}
