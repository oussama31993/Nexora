import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({
  getLocalCredentialByEmail: vi.fn(),
  recordLocalLoginFailure: vi.fn(),
  recordLocalLoginSuccess: vi.fn(),
  updateInitialLocalPassword: vi.fn(),
  getOrganizationAccess: vi.fn(),
  listOrganizations: vi.fn(),
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
  listMembers: vi.fn(),
  isLocalAuthAvailable: vi.fn(),
}));
const sdkMocks = vi.hoisted(() => ({ createSessionToken: vi.fn() }));
vi.mock("./db", () => dbMocks);
vi.mock("./_core/sdk", () => ({ sdk: sdkMocks }));

import { appRouter } from "./routers";
import { hashPassword } from "./_core/passwords";
import { COOKIE_NAME } from "../shared/const";

const validPassword = "UnMotDePasseInitial-Securise-2026";
let passwordHash = "";
function caller(user: unknown = null) {
  const cookies: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const api = appRouter.createCaller({
    user: user as never,
    req: { protocol: "https", headers: {} } as never,
    res: { cookie: (name: string, value: string, options: Record<string, unknown>) => cookies.push({ name, value, options }) } as never,
  });
  return { api, cookies };
}

beforeAll(async () => { passwordHash = await hashPassword(validPassword); });
beforeEach(() => {
  vi.clearAllMocks();
  sdkMocks.createSessionToken.mockResolvedValue("signed-local-session");
  dbMocks.isLocalAuthAvailable.mockResolvedValue(true);
  dbMocks.getLocalCredentialByEmail.mockResolvedValue({
    credential: { passwordHash, failedAttempts: 0, lockedUntil: null, mustChangePassword: true },
    user: { id: 12, openId: "local-random", email: "membre@example.com", name: "Membre", loginMethod: "local" },
  });
  dbMocks.recordLocalLoginSuccess.mockResolvedValue({
    id: 12, openId: "local-random", email: "membre@example.com", name: "Membre", loginMethod: "local",
  });
  dbMocks.updateInitialLocalPassword.mockResolvedValue(true);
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
    expect(sdkMocks.createSessionToken).toHaveBeenCalledWith("local-random", expect.objectContaining({ expiresInMs: 12 * 60 * 60 * 1000 }));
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

    dbMocks.isLocalAuthAvailable.mockResolvedValue(true);
  dbMocks.getLocalCredentialByEmail.mockResolvedValue({
      credential: { passwordHash, failedAttempts: 8, lockedUntil: new Date(Date.now() + 60_000), mustChangePassword: true },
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
    await expect(caller({ openId: "local-random", mustChangePassword: false }).api.auth.changeInitialPassword({ password: "NouveauMotDePasse-Securise-2026" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
