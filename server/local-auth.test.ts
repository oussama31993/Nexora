import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({
  getLocalCredentialByEmail: vi.fn(),
  recordLocalLoginFailure: vi.fn(),
  recordLocalLoginSuccess: vi.fn(),
  updateInitialLocalPassword: vi.fn(),
  revokeSession: vi.fn(),
  getOrganizationAccess: vi.fn(),
  listOrganizations: vi.fn(),
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
  listMembers: vi.fn(),
  isLocalAuthAvailable: vi.fn(),
}));
const sdkMocks = vi.hoisted(() => ({ createSessionToken: vi.fn(), verifySession: vi.fn() }));
vi.mock("./db", () => dbMocks);
vi.mock("./_core/sdk", () => ({ sdk: sdkMocks }));

import { appRouter } from "./routers";
import { hashPassword } from "./_core/passwords";
import { COOKIE_NAME } from "../shared/const";

const validPassword = "UnMotDePasseInitial-Securise-2026";
let passwordHash = "";
function caller(user: unknown = null, headers: Record<string, string> = {}) {
  const cookies: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const clearedCookies: { name: string; options: Record<string, unknown> }[] = [];
  const api = appRouter.createCaller({
    user: user as never,
    req: { protocol: "https", headers } as never,
    res: {
      cookie: (name: string, value: string, options: Record<string, unknown>) => cookies.push({ name, value, options }),
      clearCookie: (name: string, options: Record<string, unknown>) => clearedCookies.push({ name, options }),
    } as never,
  });
  return { api, cookies, clearedCookies };
}

beforeAll(async () => { passwordHash = await hashPassword(validPassword); });
beforeEach(() => {
  vi.clearAllMocks();
  sdkMocks.createSessionToken.mockResolvedValue("signed-local-session");
  sdkMocks.verifySession.mockResolvedValue(null);
  dbMocks.isLocalAuthAvailable.mockResolvedValue(true);
  dbMocks.getLocalCredentialByEmail.mockResolvedValue({
    credential: { passwordHash, failedAttempts: 0, lockedUntil: null, mustChangePassword: true, sessionVersion: 0 },
    user: { id: 12, openId: "local-random", email: "membre@example.com", name: "Membre", loginMethod: "local" },
  });
  dbMocks.recordLocalLoginSuccess.mockResolvedValue({
    id: 12, openId: "local-random", email: "membre@example.com", name: "Membre", loginMethod: "local",
  });
  dbMocks.updateInitialLocalPassword.mockResolvedValue(1);
  dbMocks.revokeSession.mockResolvedValue(undefined);
});

describe("local account authentication", () => {
  it("keeps local authentication unavailable before the credential migration", async () => {
    dbMocks.isLocalAuthAvailable.mockResolvedValue(false);
    const { api } = caller();
    await expect(api.auth.localAvailability()).resolves.toBe(false);
    await expect(api.auth.localLogin({ email: "membre@example.com", password: validPassword })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(dbMocks.getLocalCredentialByEmail).not.toHaveBeenCalled();
  });

  it("creates a short-lived secure session after a valid password", async () => {
    const { api, cookies } = caller();
    await expect(api.auth.localLogin({ email: " Membre@Example.com ", password: validPassword })).resolves.toEqual({ success: true });
    expect(dbMocks.getLocalCredentialByEmail).toHaveBeenCalledWith("membre@example.com");
    expect(dbMocks.recordLocalLoginSuccess).toHaveBeenCalledWith("local-random");
    expect(sdkMocks.createSessionToken).toHaveBeenCalledWith("local-random", expect.objectContaining({ expiresInMs: 12 * 60 * 60 * 1000, sessionVersion: 0 }));
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatchObject({ name: COOKIE_NAME, value: "signed-local-session", options: { httpOnly: true, secure: true, sameSite: "none", maxAge: 12 * 60 * 60 * 1000 } });
  });

  it("does not disclose unknown emails and burns password work", async () => {
    const { api, cookies } = caller();
    dbMocks.getLocalCredentialByEmail.mockResolvedValue(undefined);
    await expect(api.auth.localLogin({ email: "absent@example.com", password: validPassword })).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
    expect(cookies).toHaveLength(0);
    expect(dbMocks.recordLocalLoginFailure).not.toHaveBeenCalled();
  });

  it("records a failed password and refuses locked accounts with the same generic response", async () => {
    const { api } = caller();
    await expect(api.auth.localLogin({ email: "membre@example.com", password: "wrong-password" })).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
    expect(dbMocks.recordLocalLoginFailure).toHaveBeenCalledWith("local-random");

    dbMocks.getLocalCredentialByEmail.mockResolvedValue({
      credential: { passwordHash, failedAttempts: 8, lockedUntil: new Date(Date.now() + 60_000), mustChangePassword: true, sessionVersion: 0 },
      user: { id: 12, openId: "local-random", email: "membre@example.com", name: "Membre", loginMethod: "local" },
    });
    await expect(api.auth.localLogin({ email: "membre@example.com", password: validPassword })).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "E-mail ou mot de passe incorrect." });
    expect(dbMocks.recordLocalLoginFailure).toHaveBeenCalledTimes(1);
  });

  it("accepts only the forced initial password change and stores a derived hash", async () => {
    const { api } = caller({ openId: "local-random", mustChangePassword: true });
    await expect(api.auth.changeInitialPassword({ password: "NouveauMotDePasse-Securise-2026" })).resolves.toEqual({ success: true });
    const [openId, newHash] = dbMocks.updateInitialLocalPassword.mock.calls[0];
    expect(openId).toBe("local-random");
    expect(newHash).toMatch(/^scrypt\$32768\$/);
    expect(newHash).not.toContain("NouveauMotDePasse-Securise-2026");
    expect(sdkMocks.createSessionToken).toHaveBeenCalledWith("local-random", expect.objectContaining({ sessionVersion: 1 }));
    await expect(caller({ openId: "local-random", mustChangePassword: false }).api.auth.changeInitialPassword({ password: "NouveauMotDePasse-Securise-2026" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("revokes the Bearer session when logout also receives an empty session cookie", async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    sdkMocks.verifySession.mockResolvedValue({ openId: "local-random", jti: "bearer-jti", exp: expiresAt });
    const { api, clearedCookies } = caller(null, { cookie: `${COOKIE_NAME}=`, authorization: "Bearer signed-session" });
    await expect(api.auth.logout()).resolves.toEqual({ success: true });
    expect(sdkMocks.verifySession).toHaveBeenCalledWith("signed-session");
    expect(dbMocks.revokeSession).toHaveBeenCalledWith("bearer-jti", "local-random", new Date(expiresAt * 1000));
    expect(clearedCookies).toHaveLength(1);
  });

  it("does not report logout success when server-side revocation fails", async () => {
    sdkMocks.verifySession.mockResolvedValue({ openId: "local-random", jti: "cookie-jti", exp: Math.floor(Date.now() / 1000) + 600 });
    dbMocks.revokeSession.mockRejectedValue(new Error("revocation storage unavailable"));
    const { api, clearedCookies } = caller(null, { cookie: `${COOKIE_NAME}=signed-session` });
    await expect(api.auth.logout()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(clearedCookies).toHaveLength(1);
  });
});
