import { describe, expect, it } from "vitest";
import { parseLoginIdentifier } from "../../src/lib/auth/identity";
import { generateRecoveryCodes, normalizeRecoveryCode } from "../../src/lib/auth/recovery";

describe("login identifiers", () => {
  it("treats an address as email and a handle as username", () => {
    expect(parseLoginIdentifier("  Jayneel ")).toEqual({ kind: "username", value: "jayneel" });
    expect(parseLoginIdentifier("You@Example.com")).toEqual({ kind: "email", value: "you@example.com" });
  });
});

describe("recovery codes", () => {
  it("normalizes punctuation and keeps generated codes unique", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(normalizeRecoveryCode("ab12-cd34")).toBe("AB12CD34");
  });
});
