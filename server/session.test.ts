import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_MS } from "../shared/const";
import { sdk } from "./_core/sdk";

afterEach(() => vi.unstubAllEnvs());

describe("signed sessions", () => {
  it("carry a unique jti, a short expiry and are readable for revocation", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "project-test");
    vi.stubEnv("MANUS_JWT_SECRET", "unit-test-signing-key-never-deployed");
    const first = await sdk.verifySession(await sdk.createSessionToken("user-a", { name: "A" }));
    const second = await sdk.verifySession(await sdk.createSessionToken("user-a", { name: "A" }));
    expect(first?.jti).toBeTruthy();
    expect(first?.jti).not.toBe(second?.jti);
    expect(first?.iat).toBeTypeOf("number");
    const lifetimeMs = ((first?.exp ?? 0) - (first?.iat ?? 0)) * 1000;
    expect(lifetimeMs).toBeLessThanOrEqual(SESSION_MS);
    expect(lifetimeMs).toBeLessThan(31 * 24 * 60 * 60 * 1000); // no longer a one-year session
  });

  it("honors an explicit shorter lifetime", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "project-test");
    vi.stubEnv("MANUS_JWT_SECRET", "unit-test-signing-key-never-deployed");
    const session = await sdk.verifySession(await sdk.createSessionToken("user-b", { expiresInMs: 12 * 60 * 60 * 1000 }));
    expect(((session?.exp ?? 0) - (session?.iat ?? 0))).toBe(12 * 60 * 60);
  });

  it("carries the local session version used to invalidate parallel logins", async () => {
    vi.stubEnv("MANUS_PROJECT_ID", "project-test");
    vi.stubEnv("MANUS_JWT_SECRET", "unit-test-signing-key-never-deployed");
    const session = await sdk.verifySession(await sdk.createSessionToken("local-user", { sessionVersion: 3 }));
    expect(session?.sessionVersion).toBe(3);
  });
});
