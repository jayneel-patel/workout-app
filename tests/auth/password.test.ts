import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/lib/auth/password";
import { safeNextPath } from "../../src/lib/auth/nextPath";

describe("password hashing", () => {
  it("accepts the original password and rejects a different one", async () => {
    const stored = await hashPassword("correct horse");
    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("wrong horse", stored)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps in-app paths and falls back for anything else", () => {
    expect(safeNextPath("/workouts")).toBe("/workouts");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath(null, "/onboarding")).toBe("/onboarding");
  });
});
