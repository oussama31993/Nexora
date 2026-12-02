import { exportSPKI, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheLicenseCertificate, readCachedLicenseState, type LicenseCertificate } from "./license-cache";

const data = new Map<string, string>();
const storage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value); },
  removeItem: (key: string) => { data.delete(key); },
};

async function createCertificate(organizationId: number, extraGraceMs = 0): Promise<LicenseCertificate> {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const issuedAt = Math.floor(Date.now() / 1000);
  const entitlementEnd = new Date((issuedAt + 365 * 24 * 60 * 60) * 1000);
  const offlineUntil = new Date((issuedAt + 30 * 24 * 60 * 60 + extraGraceMs / 1000) * 1000);
  const token = await new SignJWT({
    organizationId,
    licenseVersion: 1,
    entitlementExpiresAt: Math.floor(entitlementEnd.getTime() / 1000),
    offlineUntil: Math.floor(offlineUntil.getTime() / 1000),
  }).setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
    .setIssuer("nexora-license-v1").setSubject(String(organizationId))
    .setIssuedAt(issuedAt).setExpirationTime(Math.floor(offlineUntil.getTime() / 1000)).sign(privateKey);
  return {
    token,
    publicKey: await exportSPKI(publicKey),
    organizationId,
    expiresAt: entitlementEnd,
    offlineUntil,
  };
}

describe("offline license certificate cache", () => {
  beforeEach(() => { data.clear(); vi.stubGlobal("localStorage", storage); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("validates a signed certificate only for its organization", async () => {
    const certificate = await createCertificate(7);
    vi.stubEnv("VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM", certificate.publicKey);
    expect(await cacheLicenseCertificate(certificate)).toBe(true);
    expect(await readCachedLicenseState(7)).toBe("valid");
    expect(await readCachedLicenseState(8)).toBe("missing");
  });

  it("rejects a certificate granting more than 30 days of offline grace", async () => {
    const certificate = await createCertificate(7, 60_000);
    vi.stubEnv("VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM", certificate.publicKey);
    expect(await cacheLicenseCertificate(certificate)).toBe(false);
    expect(await readCachedLicenseState(7)).toBe("missing");
  });

  it("rejects an altered signature", async () => {
    const certificate = await createCertificate(7);
    vi.stubEnv("VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM", certificate.publicKey);
    expect(await cacheLicenseCertificate(certificate)).toBe(true);
    const [header, payload, signature] = certificate.token.split(".");
    const alteredSignature = `${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}`;
    data.set("nexora-license-certificate-v1:7", JSON.stringify({
      ...certificate,
      cachedAt: Date.now(),
      token: `${header}.${payload}.${alteredSignature}`,
    }));
    expect(await readCachedLicenseState(7)).toBe("expired");
  });
});
