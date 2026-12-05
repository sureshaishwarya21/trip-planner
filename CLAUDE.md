# Quorum

Quorum is a group trip planner for friend groups. It collects everyone's preferences once per person, finds dates that work across real calendars, recommends flights and lodging that are fair to the whole group, splits costs, and sends reminders. A trip starts one of two ways: the group asks Quorum to help plan a new trip (`entry_mode = new`), or the organizer brings in a trip that's already planned by pasting its bookings (`entry_mode = imported`).

The product name lives in one config constant. Never hard-code "Quorum" in UI, emails, or page titles; read it from that constant.

## Where things are

- `docs/prd.md`: full product spec (converted from `docs/prd.pdf`, which is the source of record). Diagrams are in `docs/prd-assets/`.
- `docs/handoff-m0.md`: the PM's engineering handoff for M0. It overrides the PRD wherever they disagree.
- `docs/specs/`: one spec per milestone or feature with acceptance criteria. `docs/specs/m0.md` is current and records PM decisions that override both documents above.

## Current milestone

M0 only: accounts, friend groups, invites, profiles, trips with both entry modes, and trip import. Hard deadline Dec 21, 2026, so the 24-person Jan 29-31 cabin trip can join, fill profiles, and see the imported trip. Calendar sync, the date solver, flights, Splitwise, payments, reminders, itineraries, and per-trip questionnaires are later milestones. If M0 work seems to need one of them, stop and ask the PM.

## Stack (decided; ask before changing)

- Next.js App Router with TypeScript, deployed on Vercel.
- Supabase for Postgres, auth (email magic link plus 6-digit code), and row-level security. Schema lives in Supabase migrations in the repo, never dashboard clicks.
- Resend as the custom SMTP sender for Supabase auth emails, switched on once the Quorum domain exists. Until then, development and testing use Supabase's built-in sender.
- Anthropic SDK for trip import, behind an adapter. The Claude model name lives in a single config constant.
- Tailwind for styling. Mobile first: every screen must work at phone width before desktop.
- Vitest for unit tests, Playwright for end-to-end tests.

## Rules for every line of code

1. Never store passport numbers, government ID numbers, loyalty account numbers, card numbers, or raw calendar event titles. On visas, the profile holds citizenship country and a free-text note the person writes, nothing more.
2. Every table has row-level security. A user reads and writes only rows for groups and trips they belong to. A test proves a non-member can't read a group's data.
3. Money is stored as integer cents (minor units) with a currency code.
4. External services (Anthropic now; Duffel, Google Calendar, Splitwise later) are called only through an adapter in `/lib/providers`. Pages and API routes never import a vendor SDK directly.
5. Secrets live in `.env.local` and Vercel environment settings. Never commit one and never ask for one in chat. `.env.example` lists every variable with a comment on where to get it.
6. Every feature ships with a Playwright test of its main flow and unit tests for its logic.
7. Raw pasted import text is discarded after extraction; only confirmed fields are stored.

## Working agreement

- The PM reviews every plan and every pull request. Stop at each review gate in `docs/handoff-m0.md`.
- One feature per branch and pull request. Run tests until they pass before calling it ready.
- Before asking to merge anything touching auth, RLS, or the import adapter, review the diff for security problems and report what was checked.
- Reports are short: what's done, preview link, what was tested, decisions made without the PM, open questions. No large code blocks in chat.
- Ask when a decision is hard to undo, the spec is ambiguous, or there's a real tradeoff. Decide naming, file layout, styling details, and in-stack library choices yourself and mention them.
- Keep this file current as the project changes.

## Commands

Local setup needs Node 22+ and Docker. First run: `npm install`, `npm run db:start`, `npm run db:env`, then `npm run dev`. Full list in README.md.

```bash
npm run dev        # dev server at http://127.0.0.1:3000
npm test           # Vitest unit tests
npm run e2e        # Playwright end-to-end tests (phone and desktop)
npm run typecheck  # route types + tsc --noEmit
npm run lint       # ESLint
npm run db:start   # local Supabase (migrations applied); mail catcher at :54324
npm run db:reset   # rebuild local database from supabase/migrations
npm run db:env     # write .env.local from local Supabase
```

## Code layout

- `app/`: routes and pages (Next.js 16 App Router, Cache Components on). This Next version differs from older training data; check `node_modules/next/dist/docs/` before using an API (see AGENTS.md). Middleware is called `proxy` in this version.
- `lib/config.ts`: `APP_NAME`, `CLAUDE_MODEL`, `CLAUDE_EFFORT`.
- `lib/supabase/`: Supabase clients (server with user session, browser, anonymous).
- `lib/providers/`: one adapter per external vendor.
- `supabase/migrations/`: the schema, as SQL migrations.
- `tests/unit/`: Vitest. `e2e/`: Playwright.
