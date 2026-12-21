# Quorum

A group trip planner for friend groups. Product context, rules, and the working agreement are in [CLAUDE.md](CLAUDE.md). Specs are in [docs/specs/](docs/specs/). The current one is [the agent POC spec](docs/specs/agent-poc.md), built on [the M0 spec](docs/specs/m0.md).

## Stack

Next.js (App Router, TypeScript) on Vercel, Supabase (Postgres, auth, row-level security), Tailwind, Vitest, and Playwright. Claude (trip import and the chat agent) and the iMessage provider are called through adapters in `lib/providers`. Features live once in `lib/core` and are shared by the web screens and the agent.

## Local setup

You need Node 22 or later and Docker (the Supabase CLI runs Postgres, auth, and a mail catcher in containers).

```bash
npm install
```

```bash
npm run db:start
```

```bash
npm run db:env
```

```bash
npm run dev
```

`db:start` starts local Supabase and applies every migration in `supabase/migrations`. `db:env` writes `.env.local` from the running stack, so you never copy keys by hand. The app runs at http://127.0.0.1:3000. Any auth email sent locally lands in the mail catcher at http://127.0.0.1:54324.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates route types, then runs `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run test:db` | Vitest against local Supabase: row-level security and core actions |
| `npm run e2e` | Playwright tests at phone and desktop sizes (starts the app itself) |
| `npm run db:start` / `db:stop` | Start or stop local Supabase |
| `npm run db:reset` | Recreate the local database from migrations |
| `npm run db:env` | Write `.env.local` from local Supabase |
| `npm run db:status` | Show local Supabase URLs |
| `npm run db:types` | Regenerate the TypeScript types for the schema |

## Schema changes

Every schema change is a new SQL file in `supabase/migrations`, never a dashboard edit. Create one with `npx supabase migration new <name>`, run `npm run db:reset` to apply it locally, then `npm run db:types`. Every new table needs RLS policies and `revoke all ... from anon`.

## Environments

| Environment | Vercel | Supabase project |
|---|---|---|
| Local | `npm run dev` | Local stack in Docker |
| Preview (every pull request) | Preview deployments | `quorum-staging` |
| Production | Production deployment from `main` | `quorum-prod` |

Every environment variable is listed with where to get it in [.env.example](.env.example). A daily Vercel cron job calls `/api/keep-alive` so the free-tier Supabase projects don't pause.

## CI

GitHub Actions runs lint, typecheck, and unit tests in one job, and starts local Supabase, runs the database tests, builds the app, and runs Playwright in another. Both must pass before merging.
