import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./passwords";

describe("local password hashing", () => {
  it("stores salted scrypt hashes and verifies only the matching password", async () => {
    const password = "MotDePasse-Provisoire-2026";
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$[\da-f]{32}\$[\da-f]{128}$/);
    expect(second).not.toBe(first);
    await expect(verifyPassword(password, first)).resolves.toBe(true);
    await expect(verifyPassword("mauvais-mot-de-passe", first)).resolves.toBe(false);
  });

  it("rejects malformed or unsafe stored hash parameters without deriving", async () => {
    await expect(verifyPassword("password", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("password", "scrypt$99999999$8$1$00000000000000000000000000000000$" + "0".repeat(128))).resolves.toBe(false);
  });
});
