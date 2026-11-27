import { describe, expect, it } from "vitest";
import { matchesCsrfToken } from "./csrf";

describe("double-submit CSRF validation", () => {
  it("accepts only an exact cookie/header token match", () => {
    expect(matchesCsrfToken("token-1", "token-1")).toBe(true);
    expect(matchesCsrfToken("token-1", "token-2")).toBe(false);
    expect(matchesCsrfToken(undefined, "token-1")).toBe(false);
    expect(matchesCsrfToken("token-1", undefined)).toBe(false);
  });
});
