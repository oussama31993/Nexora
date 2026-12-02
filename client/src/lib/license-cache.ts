import { importSPKI, jwtVerify } from "jose";

export type LicenseCertificate = {
  token: string;
  publicKey: string;
  organizationId: number;
  expiresAt: string | Date;
  offlineUntil: string | Date;
};

type CachedLicenseCertificate = LicenseCertificate & { cachedAt: number };
const CACHE_PREFIX = "nexora-license-certificate-v1:";
const GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const ISSUER = "nexora-license-v1";
function trustedPublicKey(): string | undefined {
  return import.meta.env.VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM as string | undefined;
}

export function clearCachedLicenseCertificate(organizationId: number): void {
  try { localStorage.removeItem(`${CACHE_PREFIX}${organizationId}`); } catch { /* Storage may be unavailable. */ }
}

export async function cacheLicenseCertificate(certificate: LicenseCertificate): Promise<boolean> {
  if (!Number.isSafeInteger(certificate.organizationId) || certificate.organizationId < 1) return false;
  const local = {
    ...certificate,
    expiresAt: new Date(certificate.expiresAt).toISOString(),
    offlineUntil: new Date(certificate.offlineUntil).toISOString(),
    cachedAt: Date.now(),
  } satisfies CachedLicenseCertificate;
  const result = await validate(local, certificate.organizationId);
  if (!result.valid) return false;
  try {
    localStorage.setItem(`${CACHE_PREFIX}${certificate.organizationId}`, JSON.stringify(local));
    return true;
  } catch {
    return false;
  }
}

export async function readCachedLicenseState(organizationId: number): Promise<"valid" | "expired" | "missing"> {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${organizationId}`);
    if (!raw) return "missing";
    const parsed = JSON.parse(raw) as CachedLicenseCertificate;
    const result = await validate(parsed, organizationId);
    return result.valid ? "valid" : "expired";
  } catch {
    return "expired";
  }
}

async function validate(cache: CachedLicenseCertificate, organizationId: number): Promise<{ valid: boolean }> {
  const trustedKey = trustedPublicKey();
  if (cache.organizationId !== organizationId || typeof cache.token !== "string" || !cache.publicKey || !trustedKey) return { valid: false };
  if (cache.publicKey.trim() !== trustedKey.trim()) return { valid: false };
  const cachedAt = Number(cache.cachedAt);
  const deadline = new Date(cache.offlineUntil).getTime();
  const entitlementEnd = new Date(cache.expiresAt).getTime();
  const now = Date.now();
  if (!Number.isFinite(cachedAt) || cachedAt > now + 60_000 || now - cachedAt > GRACE_MS) return { valid: false };
  if (!Number.isFinite(deadline) || !Number.isFinite(entitlementEnd) || deadline > cachedAt + GRACE_MS || deadline > entitlementEnd || now >= deadline || now >= entitlementEnd) return { valid: false };
  try {
    const publicKey = await importSPKI(trustedKey, "EdDSA");
    const { payload } = await jwtVerify(cache.token, publicKey, { issuer: ISSUER, subject: String(organizationId), algorithms: ["EdDSA"] });
    if (payload.organizationId !== organizationId || !Number.isSafeInteger(payload.licenseVersion) || Number(payload.licenseVersion) < 1 || payload.offlineUntil !== Math.floor(deadline / 1000) || payload.entitlementExpiresAt !== Math.floor(entitlementEnd / 1000)) return { valid: false };
    return { valid: true };
  } catch {
    return { valid: false };
  }
}
