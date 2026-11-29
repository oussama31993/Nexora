import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "../shared/const";

const dbMocks = vi.hoisted(() => ({
  getUserByOpenId: vi.fn(),
  upsertUser: vi.fn(),
  getLocalCredentialStatus: vi.fn(),
  isSessionRevoked: vi.fn(),
}));
vi.mock("./db", () => dbMocks);

import { sdk } from "./_core/sdk";

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MANUS_PROJECT_ID", "project-test");
  vi.stubEnv("MANUS_JWT_SECRET", "unit-test-signing-key-never-deployed");
  dbMocks.getUserByOpenId.mockResolvedValue({
    id: 12,
    openId: "local-versioned",
    name: "Local User",
    email: "local@example.test",
    loginMethod: "local",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  });
  dbMocks.upsertUser.mockResolvedValue(undefined);
  dbMocks.getLocalCredentialStatus.mockResolvedValue({
    mustChangePassword: false,
    passwordChangedAt: new Date(),
    sessionVersion: 1,
  });
  dbMocks.isSessionRevoked.mockResolvedValue(false);
});

describe("local session version invalidation", () => {
  it("rejects a token minted before a password change, even within the same second", async () => {
    const token = await sdk.createSessionToken("local-versioned", { sessionVersion: 0 });
    const request = {
      path: "/api/trpc/workspace.list",
      headers: { cookie: `${COOKIE_NAME}=${token}` },
    } as never;

    await expect(sdk.authenticateRequest(request)).rejects.toMatchObject({
      message: "Session invalidated after password change",
    });
  });

  it("accepts a fresh token carrying the current password version", async () => {
    const token = await sdk.createSessionToken("local-versioned", { sessionVersion: 1 });
    const request = {
      path: "/api/trpc/workspace.list",
      headers: { cookie: `${COOKIE_NAME}=${token}` },
    } as never;

    await expect(sdk.authenticateRequest(request)).resolves.toMatchObject({
      openId: "local-versioned",
      mustChangePassword: false,
    });
  });
});
