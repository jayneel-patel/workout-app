# Hosting (free tier, small private audience)

Target users: you + close friends. No need for heavy infra.

## Chosen stack

| Piece | Service | Free tier role |
|---|---|---|
| Web app + API | **Vercel** | Next.js (App Router). Server actions / route handlers = “backend”. |
| Postgres (always reachable) | **Supabase** | Hosted Postgres + Auth later. Same SQL migrations as local Docker. |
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
4. `vercel` link + set `DATABASE_URL` (and later Supabase Auth keys).
5. Deploy. Friends get accounts via Auth when multi-user UI exists.

## Security baseline

- Never commit `.env`. Personal notes stay gitignored.
- Production DB is private; RLS / Auth come before inviting others.
- Seed user is local-only convenience; production users come from Auth.
