import { createPublicKey } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { importPKCS8, SignJWT } from "jose";
import { organizations, organizationLicenses, platformSettings } from "../drizzle/schema";
import { getDb } from "./db";

const ENFORCEMENT_KEY = "license_enforcement_enabled";
const OFFLINE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const LICENSE_ISSUER = "nexora-license-v1";

export class LicenseAccessDeniedError extends Error {}
export class LicenseSystemUnavailableError extends Error {}

function databaseUnavailable(): Error {
  return new Error("Database is not available");
}
function isMissingTable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: string; message?: string };
  return candidate.code === "ER_NO_SUCH_TABLE" || /doesn't exist|does not exist|unknown table/i.test(candidate.message ?? "");
}
function addOneCalendarYear(date: Date): Date {
  const result = new Date(date);
  result.setUTCFullYear(result.getUTCFullYear() + 1);
  return result;
}

export type LicenseRow = {
  organizationId: number;
  status: "active" | "suspended";
  activatedAt: Date;
  expiresAt: Date;
  version: number;
  grantedBy: string;
  updatedAt: Date;
};

export async function getLicenseEnforcementEnabled(): Promise<boolean> {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  try {
    const rows = await db.select({ value: platformSettings.value })
      .from(platformSettings).where(eq(platformSettings.key, ENFORCEMENT_KEY)).limit(1);
    return rows[0]?.value === "true";
  } catch (error) {
    // Never infer that enforcement is off from a missing settings table.
    if (isMissingTable(error)) throw new LicenseSystemUnavailableError("La migration des licences est requise; accès refusé par sécurité.");
    throw error;
  }
}

export async function getOrganizationLicense(organizationId: number): Promise<LicenseRow | null> {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  const rows = await db.select().from(organizationLicenses)
    .where(eq(organizationLicenses.organizationId, organizationId)).limit(1);
  return (rows[0] as LicenseRow | undefined) ?? null;
}

export async function listPlatformLicenses() {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  const [enforcementEnabled, rows] = await Promise.all([
    getLicenseEnforcementEnabled(),
    db.select({
      organizationId: organizations.id,
      organizationName: organizations.name,
      activity: organizations.activity,
      licenseStatus: organizationLicenses.status,
      activatedAt: organizationLicenses.activatedAt,
      expiresAt: organizationLicenses.expiresAt,
      version: organizationLicenses.version,
      updatedAt: organizationLicenses.updatedAt,
    }).from(organizations)
      .leftJoin(organizationLicenses, eq(organizationLicenses.organizationId, organizations.id))
      .orderBy(desc(organizations.createdAt)),
  ]);
  return {
    enforcementEnabled,
    signingKeyConfigured: Boolean(process.env.NEXORA_LICENSE_PRIVATE_KEY_PEM && process.env.VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM),
    organizations: rows,
  };
}

export async function setLicenseEnforcementEnabled(enabled: boolean) {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  if (enabled) {
    const privatePem = process.env.NEXORA_LICENSE_PRIVATE_KEY_PEM;
    const publicPem = process.env.VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM;
    if (!privatePem) throw new Error("Configurez d’abord la clé de signature NEXORA avant d’activer l’application des licences.");
    if (!publicPem) throw new Error("Configurez la clé publique NEXORA épinglée dans le client avant d’activer les licences.");
    try {
      await importPKCS8(privatePem, "EdDSA");
    } catch {
      throw new Error("La clé de signature NEXORA doit être une clé privée Ed25519 au format PEM PKCS#8.");
    }
    const derivedPublicKey = createPublicKey(privatePem).export({ type: "spki", format: "pem" }).toString().trim();
    if (derivedPublicKey !== publicPem.trim()) throw new Error("Les clés privée et publique de signature NEXORA ne correspondent pas.");
  }
  await db.insert(platformSettings).values({ key: ENFORCEMENT_KEY, value: String(enabled) })
    .onDuplicateKeyUpdate({ set: { value: String(enabled) } });
  return { enabled };
}

export async function grantOrRenewOrganizationLicense(organizationId: number, adminOpenId: string) {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  return db.transaction(async tx => {
    const org = await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, organizationId)).limit(1);
    if (!org.length) return null;
    const previous = await tx.select().from(organizationLicenses)
      .where(eq(organizationLicenses.organizationId, organizationId)).for("update").limit(1);
    const now = new Date();
    const current = previous[0] as LicenseRow | undefined;
    const base = current && current.expiresAt.getTime() > now.getTime() ? current.expiresAt : now;
    const expiresAt = addOneCalendarYear(base);
    const record = {
      organizationId,
      status: "active" as const,
      activatedAt: current?.activatedAt ?? now,
      expiresAt,
      version: (current?.version ?? 0) + 1,
      grantedBy: adminOpenId,
    };
    await tx.insert(organizationLicenses).values(record).onDuplicateKeyUpdate({
      set: { status: "active", expiresAt, version: record.version, grantedBy: adminOpenId },
    });
    return { ...record, updatedAt: now };
  });
}

export async function suspendOrganizationLicense(organizationId: number) {
  const db = await getDb();
  if (!db) throw databaseUnavailable();
  const result = await db.update(organizationLicenses).set({ status: "suspended", version: sql`${organizationLicenses.version} + 1` })
    .where(and(eq(organizationLicenses.organizationId, organizationId), eq(organizationLicenses.status, "active")));
  if (Number((result as { affectedRows?: number }).affectedRows ?? 0) > 0) return true;
  const current = await getOrganizationLicense(organizationId);
  if (!current) return false;
  // Re-suspending an already suspended license remains idempotent and invalidates old offline claims.
  await db.update(organizationLicenses).set({ version: sql`${organizationLicenses.version} + 1` })
    .where(eq(organizationLicenses.organizationId, organizationId));
  return true;
}

export async function assertOrganizationLicense(organizationId: number): Promise<void> {
  if (!(await getLicenseEnforcementEnabled())) return;
  let license: LicenseRow | null;
  try {
    license = await getOrganizationLicense(organizationId);
  } catch (error) {
    // A missing licence table while enforcement settings exist is an incomplete migration, not a pass.
    if (isMissingTable(error)) throw new LicenseSystemUnavailableError("La configuration de licence est incomplète; accès refusé par sécurité.");
    throw error;
  }
  if (!license) throw new LicenseAccessDeniedError("Aucune licence NEXORA annuelle n’est attribuée à cet établissement.");
  if (license.status !== "active") throw new LicenseAccessDeniedError("La licence NEXORA de cet établissement est suspendue.");
  if (license.expiresAt.getTime() <= Date.now()) throw new LicenseAccessDeniedError("La licence NEXORA de cet établissement a expiré; reconnectez-vous après renouvellement.");
}

export async function issueOfflineCertificate(organizationId: number) {
  const enabled = await getLicenseEnforcementEnabled();
  const license = await getOrganizationLicense(organizationId);
  const now = new Date();
  if (!license || license.status !== "active" || license.expiresAt.getTime() <= now.getTime()) {
    return { enforcementEnabled: enabled, status: !license ? "unlicensed" as const : license.status === "suspended" ? "suspended" as const : "expired" as const, certificate: null };
  }
  const privatePem = process.env.NEXORA_LICENSE_PRIVATE_KEY_PEM;
  if (!privatePem) return { enforcementEnabled: enabled, status: "signing_key_missing" as const, certificate: null };
  const pinnedPublicKey = process.env.VITE_NEXORA_LICENSE_PUBLIC_KEY_PEM;
  if (!pinnedPublicKey) return { enforcementEnabled: enabled, status: "signing_key_missing" as const, certificate: null };
  const offlineUntil = new Date(Math.min(license.expiresAt.getTime(), now.getTime() + OFFLINE_GRACE_MS));
  const key = await importPKCS8(privatePem, "EdDSA");
  const token = await new SignJWT({
    organizationId,
    licenseVersion: license.version,
    entitlementExpiresAt: Math.floor(license.expiresAt.getTime() / 1000),
    offlineUntil: Math.floor(offlineUntil.getTime() / 1000),
  })
    .setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
    .setIssuer(LICENSE_ISSUER)
    .setSubject(String(organizationId))
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(offlineUntil.getTime() / 1000))
    .sign(key);
  const publicKey = createPublicKey(privatePem).export({ type: "spki", format: "pem" }).toString();
  if (publicKey.trim() !== pinnedPublicKey.trim()) throw new Error("La clé publique intégrée au client ne correspond pas à la clé de signature serveur.");
  return {
    enforcementEnabled: enabled,
    status: "active" as const,
    certificate: { token, publicKey, organizationId, expiresAt: license.expiresAt, offlineUntil },
  };
}

export const licenseCertificateIssuer = LICENSE_ISSUER;
export const licenseOfflineGraceMs = OFFLINE_GRACE_MS;
