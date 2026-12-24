# Hosting (free tier, small private audience)

Target users: you + close friends. No need for heavy infra.

## Chosen stack

| Piece | Service | Free tier role |
|---|---|---|
| Web app + API | **Vercel** | Next.js (App Router). Server actions / route handlers = “backend”. |
| Postgres (always reachable) | **Supabase** | Hosted Postgres. Same SQL migrations as local Docker. Login lives in this app. |
| Local dev | Docker Postgres `:5433` | Identical schema; `DATABASE_URL` swap only. |

One codebase. Local = Docker. Production = Supabase `DATABASE_URL` in Vercel env vars.

## Why not separate “backend server”?

For this app, Next.js on Vercel is enough: import APIs, reads, and later logging all run as server routes against Postgres. A second host (Railway/Render) only becomes worth it if you add long-running workers (e.g. huge Health XML parses). Skip that until needed.

## Free-tier realities (honest)

- **Supabase free**: project can **pause after ~1 week idle**. First request after pause wakes it (short delay). Fine if you train regularly; if you travel for weeks, open the Supabase dashboard once or hit the app.
- **Vercel hobby**: fine for personal + a handful of users; serverless time limits mean prefer **Supabase connection pooler** (`:6543`, transaction mode) for `pg`.
- **No custom always-on VM** required on free tier.

Alternatives if Supabase ever pauses too aggressively: **Neon** (same idea: free Postgres, scales to zero, wakes on query). Schema stays portable.

## What you do later (not now)

1. Create a free Supabase project → copy pooler `DATABASE_URL`.
2. Run `npm run db:migrate` against that URL (once).
3. Optionally re-run `db:commit-notes` against Supabase **or** `pg_dump` local → restore (your call when ready).
4. `vercel` link + set `DATABASE_URL` and either `OWNER_USERNAME` or `OWNER_EMAIL`.
5. Run `npm run db:migrate` so `018_accounts.sql` and `019_account_identities.sql` are applied.
6. Deploy. The owner signs up with the configured username or email to keep the saved history and become admin. Friends sign up with their own username or email and start empty.

## Accounts

- Sign in at `/login` with a username or email. Pages and APIs require the session cookie.
- Set `OWNER_USERNAME` or `OWNER_EMAIL` before the owner creates an account. If that signup happens first with a different login, the saved history stays on the original profile.
- A person can add the username or email they skipped at signup. Both open the same account.
- Recovery codes reset a password. Admin can disable a member or issue a one-time reset code. Admin does not read another person’s training data.
- Phone login, email reset mail, and authenticator 2FA stay later, on the same identity table.

## Security baseline

- Never commit `.env`. Personal notes stay gitignored.
- Production DB is private. The app checks the signed-in user on every page and API.
- The original profile keeps its id after the owner claims it. Scripts can still target that id.
