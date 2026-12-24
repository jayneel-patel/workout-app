import { createHash, randomBytes } from "node:crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () => formatCode(randomToken(8)));
}

export function generateAdminResetCode(): string {
  return formatCode(randomToken(10));
}

function randomToken(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return out;
}

function formatCode(raw: string): string {
  return `${raw.slice(0, raw.length / 2)}-${raw.slice(raw.length / 2)}`;
}
