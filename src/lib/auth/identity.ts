export type IdentityKind = "username" | "email" | "phone";

const USERNAME_RE = /^[a-z0-9_]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function assertUsername(username: string) {
  if (!USERNAME_RE.test(username)) {
    throw new Error("Use 3 to 30 letters, numbers, or underscores for the username");
  }
}

export function assertEmail(email: string) {
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email");
}

export function assertPassword(password: string) {
  if (password.length < 8) throw new Error("Use at least 8 characters for the password");
  if (password.length > 200) throw new Error("Keep the password under 200 characters");
}

export function parseLoginIdentifier(raw: string): { kind: "username" | "email"; value: string } {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Enter your username or email");
  if (trimmed.includes("@")) {
    const email = normalizeEmail(trimmed);
    assertEmail(email);
    return { kind: "email", value: email };
  }
  const username = normalizeUsername(trimmed);
  assertUsername(username);
  return { kind: "username", value: username };
}

export function ownerLoginMatch(kind: "username" | "email", value: string): boolean {
  if (kind === "email") {
    const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
    return Boolean(owner) && owner === value;
  }
  const owner = process.env.OWNER_USERNAME?.trim().toLowerCase();
  return Boolean(owner) && owner === value;
}
