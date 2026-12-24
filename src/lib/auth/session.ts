import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { SESSION_COOKIE } from "./cookie";

export { SESSION_COOKIE };
const SESSION_DAYS = 30;

export type SessionUser = {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: "admin" | "member";
  onboardingCompleted: boolean;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  };
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await withClient(async (client) => {
    await client.query(`DELETE FROM auth_sessions WHERE expires_at < now()`);
    await client.query(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES ($1::uuid, $2, $3::timestamptz)`,
      [userId, hashToken(token), expires.toISOString()],
    );
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions(expires));
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await withClient((client) =>
      client.query(`DELETE FROM auth_sessions WHERE token_hash = $1`, [hashToken(token)]),
    );
  }
  store.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string;
      display_name: string | null;
      role: "admin" | "member";
      disabled_at: string | null;
      onboarding_completed_at: string | null;
      email: string | null;
      username: string | null;
    }>(
      `SELECT u.id::text,
              u.display_name,
              u.role,
              u.disabled_at::text,
              u.onboarding_completed_at::text,
              email.value AS email,
              username.value AS username
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN account_identities email
         ON email.user_id = u.id AND email.kind = 'email'
       LEFT JOIN account_identities username
         ON username.user_id = u.id AND username.kind = 'username'
       WHERE s.token_hash = $1 AND s.expires_at > now()
       LIMIT 1`,
      [hashToken(token)],
    );
    const row = rows[0];
    if (!row || row.disabled_at || (!row.email && !row.username)) return null;
    return {
      id: row.id,
      email: row.email,
      username: row.username,
      displayName: row.display_name?.trim() || "You",
      role: row.role === "admin" ? "admin" : "member",
      onboardingCompleted: Boolean(row.onboarding_completed_at),
    };
  });
}

export async function requirePageUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requirePageUserId(): Promise<string> {
  return (await requirePageUser()).id;
}

export async function requireAdminUser(): Promise<SessionUser> {
  const user = await requirePageUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

export async function requireApiUser(): Promise<
  { ok: true; userId: string; user: SessionUser } | { ok: false; response: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Sign in to continue" }, { status: 401 }),
    };
  }
  return { ok: true, userId: user.id, user };
}

export async function requireApiAdmin(): Promise<
  { ok: true; userId: string; user: SessionUser } | { ok: false; response: NextResponse }
> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth;
  if (auth.user.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Admin only" }, { status: 403 }),
    };
  }
  return auth;
}
