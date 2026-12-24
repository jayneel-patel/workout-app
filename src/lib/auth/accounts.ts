import type pg from "pg";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import {
  assertEmail,
  assertPassword,
  assertUsername,
  cleanDisplayName,
  normalizeEmail,
  normalizeUsername,
  ownerLoginMatch,
  parseLoginIdentifier,
  type IdentityKind,
} from "./identity";
import { hashPassword, verifyPassword } from "./password";
import {
  generateAdminResetCode,
  generateRecoveryCodes,
  hashSecret,
  normalizeRecoveryCode,
} from "./recovery";
import { assertLoginAllowed, recordLoginAttempt } from "./throttle";

export type AccountResult = {
  userId: string;
  claimedHistory: boolean;
  onboardingCompleted: boolean;
  recoveryCodes?: string[];
};

export type AccountIdentity = {
  kind: IdentityKind;
  value: string;
};

async function insertIdentity(
  client: pg.PoolClient,
  userId: string,
  kind: "username" | "email",
  value: string,
) {
  try {
    await client.query(
      `INSERT INTO account_identities (user_id, kind, value, verified_at)
       VALUES ($1::uuid, $2, $3, CASE WHEN $2 = 'username' THEN now() ELSE NULL END)`,
      [userId, kind, value],
    );
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String(err.code) : "";
    if (code === "23505") {
      throw new Error(kind === "email" ? "That email already has an account" : "That username is taken");
    }
    throw err;
  }
  if (kind === "email") {
    await client.query(`UPDATE users SET email = $2, updated_at = now() WHERE id = $1::uuid`, [userId, value]);
  }
}

async function attachConfiguredOwnerLogins(
  client: pg.PoolClient,
  userId: string,
  claimedKind: "username" | "email",
) {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase() ?? "";
  const username = process.env.OWNER_USERNAME?.trim().toLowerCase() ?? "";
  if (claimedKind !== "email" && email) {
    assertEmail(email);
    await insertIdentity(client, userId, "email", email);
  }
  if (claimedKind !== "username" && username) {
    assertUsername(username);
    await insertIdentity(client, userId, "username", username);
  }
}

async function replaceRecoveryCodes(client: pg.PoolClient, userId: string): Promise<string[]> {
  const codes = generateRecoveryCodes();
  await client.query(`DELETE FROM recovery_codes WHERE user_id = $1::uuid`, [userId]);
  for (const code of codes) {
    await client.query(
      `INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1::uuid, $2)`,
      [userId, hashSecret(normalizeRecoveryCode(code))],
    );
  }
  return codes;
}

async function findUserByIdentifier(client: pg.PoolClient, raw: string) {
  const identifier = parseLoginIdentifier(raw);
  const { rows } = await client.query<{
    id: string;
    password_hash: string | null;
    onboarding_completed_at: string | null;
    disabled_at: string | null;
    role: string;
  }>(
    `SELECT u.id::text, u.password_hash, u.onboarding_completed_at::text, u.disabled_at::text, u.role
     FROM account_identities i
     JOIN users u ON u.id = i.user_id
     WHERE i.kind = $1 AND i.value = $2
     LIMIT 1`,
    [identifier.kind, identifier.value],
  );
  return { identifier, user: rows[0] ?? null };
}

export async function listIdentities(client: pg.PoolClient, userId: string): Promise<AccountIdentity[]> {
  const { rows } = await client.query<AccountIdentity>(
    `SELECT kind, value FROM account_identities WHERE user_id = $1::uuid ORDER BY kind, value`,
    [userId],
  );
  return rows;
}

export async function signUp(
  client: pg.PoolClient,
  input: {
    method: "username" | "email";
    username?: string;
    email?: string;
    password: string;
    displayName: string;
  },
): Promise<AccountResult> {
  const displayName = cleanDisplayName(input.displayName);
  assertPassword(input.password);
  if (!displayName) throw new Error("Enter your name");
  if (displayName.length > 80) throw new Error("Keep your name under 80 characters");

  const kind = input.method;
  const value = kind === "email" ? normalizeEmail(input.email ?? "") : normalizeUsername(input.username ?? "");
  if (kind === "email") assertEmail(value);
  else assertUsername(value);

  const taken = await client.query(`SELECT 1 FROM account_identities WHERE kind = $1 AND value = $2`, [kind, value]);
  if (taken.rowCount) {
    throw new Error(kind === "email" ? "That email already has an account" : "That username is taken");
  }

  const passwordHash = await hashPassword(input.password);
  const claimOwner = ownerLoginMatch(kind, value);

  if (claimOwner) {
    const claimed = await client.query<{ id: string; onboarding_completed_at: string | null }>(
      `UPDATE users
       SET password_hash = $2,
           display_name = $3,
           role = 'admin',
           disabled_at = NULL,
           updated_at = now()
       WHERE id = $1::uuid
         AND password_hash IS NULL
       RETURNING id::text, onboarding_completed_at::text`,
      [LOCAL_SEED_USER_ID, passwordHash, displayName],
    );
    if (claimed.rows[0]) {
      await insertIdentity(client, claimed.rows[0].id, kind, value);
      await attachConfiguredOwnerLogins(client, claimed.rows[0].id, kind);
      const recoveryCodes = await replaceRecoveryCodes(client, claimed.rows[0].id);
      return {
        userId: claimed.rows[0].id,
        claimedHistory: true,
        onboardingCompleted: Boolean(claimed.rows[0].onboarding_completed_at),
        recoveryCodes,
      };
    }
  }

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO users (password_hash, display_name, preferred_weight_unit, timezone, role)
     VALUES ($1, $2, 'lb', 'America/New_York', 'member')
     RETURNING id::text`,
    [passwordHash, displayName],
  );
  const userId = inserted.rows[0]!.id;
  await insertIdentity(client, userId, kind, value);
  const recoveryCodes = await replaceRecoveryCodes(client, userId);
  return {
    userId,
    claimedHistory: false,
    onboardingCompleted: false,
    recoveryCodes,
  };
}

export async function logIn(
  client: pg.PoolClient,
  input: { identifier: string; password: string },
): Promise<AccountResult> {
  const parsed = parseLoginIdentifier(input.identifier);
  await assertLoginAllowed(client, parsed.value);
  if (!input.password) throw new Error("Enter your password");

  const found = await findUserByIdentifier(client, input.identifier);
  const user = found.user;
  const ok =
    Boolean(user?.password_hash) &&
    !user?.disabled_at &&
    (await verifyPassword(input.password, user!.password_hash!));

  await recordLoginAttempt(client, parsed.value, ok);
  if (!ok || !user) throw new Error("Username, email, or password is incorrect");

  return {
    userId: user.id,
    claimedHistory: user.id === LOCAL_SEED_USER_ID,
    onboardingCompleted: Boolean(user.onboarding_completed_at),
  };
}

export async function addIdentity(
  client: pg.PoolClient,
  userId: string,
  input: { kind: "username" | "email"; value: string },
): Promise<void> {
  const value = input.kind === "email" ? normalizeEmail(input.value) : normalizeUsername(input.value);
  if (input.kind === "email") assertEmail(value);
  else assertUsername(value);

  const existing = await client.query(
    `SELECT 1 FROM account_identities WHERE user_id = $1::uuid AND kind = $2`,
    [userId, input.kind],
  );
  if (existing.rowCount) {
    throw new Error(input.kind === "email" ? "This account already has an email" : "This account already has a username");
  }
  await insertIdentity(client, userId, input.kind, value);
}

export async function regenerateRecoveryCodes(
  client: pg.PoolClient,
  userId: string,
  password: string,
): Promise<string[]> {
  const { rows } = await client.query<{ password_hash: string | null }>(
    `SELECT password_hash FROM users WHERE id = $1::uuid`,
    [userId],
  );
  if (!rows[0]?.password_hash || !(await verifyPassword(password, rows[0].password_hash))) {
    throw new Error("Password is incorrect");
  }
  return replaceRecoveryCodes(client, userId);
}

export async function changePassword(
  client: pg.PoolClient,
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  assertPassword(input.newPassword);
  const { rows } = await client.query<{ password_hash: string | null }>(
    `SELECT password_hash FROM users WHERE id = $1::uuid`,
    [userId],
  );
  if (!rows[0]?.password_hash || !(await verifyPassword(input.currentPassword, rows[0].password_hash))) {
    throw new Error("Password is incorrect");
  }
  const passwordHash = await hashPassword(input.newPassword);
  await client.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1::uuid`, [
    userId,
    passwordHash,
  ]);
  await client.query(`DELETE FROM auth_sessions WHERE user_id = $1::uuid`, [userId]);
}

export async function recoverAccount(
  client: pg.PoolClient,
  input: { identifier: string; code: string; newPassword: string },
): Promise<AccountResult> {
  const parsed = parseLoginIdentifier(input.identifier);
  await assertLoginAllowed(client, `recover:${parsed.value}`);
  assertPassword(input.newPassword);

  const found = await findUserByIdentifier(client, input.identifier);
  const user = found.user;
  const codeHash = hashSecret(normalizeRecoveryCode(input.code));

  let recovered = false;
  if (user && !user.disabled_at) {
    const recovery = await client.query(
      `UPDATE recovery_codes
       SET used_at = now()
       WHERE user_id = $1::uuid AND code_hash = $2 AND used_at IS NULL
       RETURNING id`,
      [user.id, codeHash],
    );
    const adminReset = recovery.rowCount
      ? { rowCount: 0 }
      : await client.query(
          `UPDATE admin_reset_tokens
           SET used_at = now()
           WHERE user_id = $1::uuid
             AND token_hash = $2
             AND used_at IS NULL
             AND expires_at > now()
           RETURNING id`,
          [user.id, codeHash],
        );
    recovered = Boolean(recovery.rowCount || adminReset.rowCount);
  }

  await recordLoginAttempt(client, `recover:${parsed.value}`, recovered);
  if (!user || !recovered) throw new Error("That recovery code is incorrect");

  const passwordHash = await hashPassword(input.newPassword);
  await client.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1::uuid`, [
    user.id,
    passwordHash,
  ]);
  await client.query(`DELETE FROM auth_sessions WHERE user_id = $1::uuid`, [user.id]);

  return {
    userId: user.id,
    claimedHistory: user.id === LOCAL_SEED_USER_ID,
    onboardingCompleted: Boolean(user.onboarding_completed_at),
  };
}

export async function listAdminAccounts(client: pg.PoolClient) {
  const { rows } = await client.query<{
    id: string;
    display_name: string | null;
    role: string;
    disabled_at: string | null;
    created_at: string;
    identities: string | null;
  }>(
    `SELECT u.id::text,
            u.display_name,
            u.role,
            u.disabled_at::text,
            u.created_at::text,
            string_agg(i.kind || ': ' || i.value, ', ' ORDER BY i.kind) AS identities
     FROM users u
     LEFT JOIN account_identities i ON i.user_id = u.id
     WHERE u.password_hash IS NOT NULL
     GROUP BY u.id
     ORDER BY u.created_at`,
  );
  return rows.map((row) => ({
    id: row.id,
    displayName: row.display_name?.trim() || "You",
    role: row.role,
    disabled: Boolean(row.disabled_at),
    createdAt: row.created_at,
    identities: row.identities ?? "",
  }));
}

export async function setAccountDisabled(
  client: pg.PoolClient,
  actorId: string,
  targetUserId: string,
  disabled: boolean,
): Promise<void> {
  if (actorId === targetUserId) throw new Error("You cannot disable your own admin account");
  const target = await client.query<{ role: string }>(`SELECT role FROM users WHERE id = $1::uuid`, [targetUserId]);
  if (!target.rows[0]) throw new Error("Account not found");
  if (target.rows[0].role === "admin") throw new Error("Admin accounts stay enabled");

  await client.query(
    `UPDATE users
     SET disabled_at = CASE WHEN $2 THEN now() ELSE NULL END,
         updated_at = now()
     WHERE id = $1::uuid`,
    [targetUserId, disabled],
  );
  if (disabled) {
    await client.query(`DELETE FROM auth_sessions WHERE user_id = $1::uuid`, [targetUserId]);
  }
  await client.query(
    `INSERT INTO admin_audit (actor_id, action, target_user_id) VALUES ($1::uuid, $2, $3::uuid)`,
    [actorId, disabled ? "disable_account" : "enable_account", targetUserId],
  );
}

export async function issueAdminReset(
  client: pg.PoolClient,
  actorId: string,
  targetUserId: string,
): Promise<string> {
  const target = await client.query<{ role: string; disabled_at: string | null }>(
    `SELECT role, disabled_at::text FROM users WHERE id = $1::uuid AND password_hash IS NOT NULL`,
    [targetUserId],
  );
  if (!target.rows[0]) throw new Error("Account not found");
  if (target.rows[0].role === "admin" && actorId !== targetUserId) {
    throw new Error("Use your own recovery codes for the admin account");
  }

  const code = generateAdminResetCode();
  await client.query(
    `UPDATE admin_reset_tokens SET used_at = now()
     WHERE user_id = $1::uuid AND used_at IS NULL`,
    [targetUserId],
  );
  await client.query(
    `INSERT INTO admin_reset_tokens (user_id, token_hash, created_by, expires_at)
     VALUES ($1::uuid, $2, $3::uuid, now() + interval '24 hours')`,
    [targetUserId, hashSecret(normalizeRecoveryCode(code)), actorId],
  );
  await client.query(
    `INSERT INTO admin_audit (actor_id, action, target_user_id) VALUES ($1::uuid, 'issue_reset', $2::uuid)`,
    [actorId, targetUserId],
  );
  return code;
}
