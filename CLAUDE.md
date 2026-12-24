# Quorum

Quorum is a group trip planner for friend groups. It collects everyone's preferences once per person, finds dates that work across real calendars, recommends flights and lodging that are fair to the whole group, splits costs, and sends reminders. A trip starts one of two ways: the group asks Quorum to help plan a new trip (`entry_mode = new`), or the organizer brings in a trip that's already planned by pasting its bookings (`entry_mode = imported`).

Quorum has one core and two front doors. Every feature is a backend action in `lib/core`, built once. The chat agent (in iMessage, 1:1 threads and group chats, and a web chat window) calls those actions as tools, and the web app calls the same actions from its screens.

The product name lives in one config constant. Never hard-code "Quorum" in UI, bot messages, or page titles; read it from that constant.

## Where things are

- `docs/prd.md`: full product spec (converted from `docs/prd.pdf`, which is the source of record). Diagrams are in `docs/prd-assets/`.
- `docs/handoff-m0.md`: the PM's engineering handoff for M0. It overrides the PRD wherever they disagree.
- `docs/specs/`: one spec per milestone or feature with acceptance criteria. `docs/specs/agent-poc.md` is current (approved Dec 6) and overrides `m0.md` and `m0-plan.md` where they differ; its section 14 holds the latest PM decisions. `m0-agent.md` (iMessage) is kept as a record only.
- `docs/agent/system-prompt.md`: the agent's reply and screening prompts. The code loads them from here.
- `docs/specs/build-plan.md`: the PM's six-wave plan, addenda and progress table. Re-read it at the start of each wave. The PM's design boards are the source of truth for UI; `docs/design/gap-list.md` maps them to waves.
- `docs/qa/backlog.md`: open QA findings and their status.

## Current milestone

The agent POC on top of M0, now on iMessage (`docs/specs/agent-poc.md` section 16, Dec 21): the organizer sets up a trip 1:1 with Quorum, the organizer adds Quorum to the existing group chat (creating chats waits until after the cabin trip), each friend sets up privately 1:1 by text (each answer saves to their profile as given; the web profile is optional, for private details like budget), plus pasted bookings, who's in and what's booked, RSVPs, and a read-only organizer dashboard. The 24-person Jan 29-31 cabin trip onboards this way by Jan 15; the web app with Gmail codes is the fallback. One active trip per group. Since Dec 22 the work follows the PM's six-wave build plan (`docs/specs/build-plan.md`): Waves 1 to 4 (calendar and dates; flights, maps and weather; money, imports, reminders and itinerary) are done on the branch; the cabin trip uses no invite texts (everyone joins through the intro link), and Wave 5 (invite texts and Nudge, behind an off-by-default variable) is built after the cabin trip for the March Kauai trip, using the consent model in `docs/specs/consent-model.md`. Duffel, Stripe Connect and a forwarding email address are on hold until the PM approves them. Texting invites and nudges stay behind a flag, off, until the PM approves the consent model. Next (approved Dec 22, `docs/specs/guest-planner.md`): guest mode at /try (off in production until Feb 1), cost logging and an admin view, the expert planner with evals, preference memory, and anonymous learning, as PRs A, A2, B, C, D. No paywall: limits are cost protection only.

## Stack (decided; ask before changing)

- Next.js App Router with TypeScript, deployed on Vercel.
- Supabase for Postgres, auth, and row-level security. Schema lives in Supabase migrations in the repo, never dashboard clicks. Identity is the phone number; people sign in through single-use link tokens the agent sends (30-minute expiry). The web fallback is a 6-digit email code sent through a dedicated Gmail account as Supabase's SMTP server.
- iMessage users get a placeholder address `im-<digits>@users.invalid` so Supabase sessions work. It is never shown in the UI and never used to send mail.
- Anthropic SDK behind an adapter. Models live in `lib/config.ts`: Haiku screens messages, Sonnet replies and calls tools, Opus extracts imports.
- iMessage through a managed provider behind the channel adapter in `lib/providers/channels/`. Group messages that don't name Quorum are dropped before any model call and never stored. Quorum never cold-texts anyone 1:1, and every send checks the STOP opt-out list. `MESSAGING_GROUP_MODE` (`group` or `direct`, default `direct`) decides whether Quorum may post in a group; switching is config, never code. Paid line: one Sendblue AI Agent Production line, approved Jan 8 to 31.
- $0 hosting: Vercel Hobby, Supabase free tier, the vercel.app URL. Production is `https://quorumtrips.vercel.app` (`APP_URL`; the older bay-delta domain redirects to it), and every link the app builds goes through `appUrl()` in `lib/url.ts`. No custom domain, no Resend. Anthropic spend limit is $10.
- Cost rule: never sign up for, recommend activating, or build on anything paid (or a trial that auto-converts) without sending the PM an approval request (what, exact cost, why, start date, cancel date) and getting an explicit "approved". Free tiers and sandboxes are fine.
- Tailwind for styling. Mobile first: every screen must work at phone width before desktop.
- Vitest for unit tests, Playwright for end-to-end tests.

## Rules for every line of code

1. Never store passport numbers, government ID numbers, loyalty account numbers, card numbers, or raw calendar event titles. On visas, the profile holds citizenship country and a free-text note the person writes, nothing more.
2. Every table has row-level security. A user reads and writes only rows for groups and trips they belong to. A test proves a non-member can't read a group's data. Hosted Supabase grants no table access by default, so every new table's migration grants it explicitly (`authenticated` for client tables, `service_role` always) and every new function gets an explicit `grant execute`; the local stack is set up to fail the same way.
3. Money is stored as integer cents (minor units) with a currency code.
4. External services (Anthropic now; Duffel, Google Calendar, Splitwise later) are called only through an adapter in `/lib/providers`. Pages and API routes never import a vendor SDK directly.
5. Secrets live in `.env.local` and Vercel environment settings. Never commit one and never ask for one in chat. `.env.example` lists every variable with a comment on where to get it.
6. Every feature ships with a Playwright test of its main flow and unit tests for its logic.
7. Raw pasted import text is discarded after extraction; only confirmed fields are stored.
8. Budget comfort, visa notes, and citizenship are asked on the web confirm page only, never in a chat. The agent never stores what people type; its conversation state is structured data plus its own last message.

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
npm run test:db    # Vitest against local Supabase (needs db:start and db:env)
npm run e2e        # Playwright end-to-end tests (phone and desktop)
npm run eval       # the eval set against the real API (costs cents; see evals/)
npm run typecheck  # route types + tsc --noEmit
npm run lint       # ESLint
npm run db:start   # local Supabase (migrations applied); mail catcher at :54324
npm run db:reset   # rebuild local database from supabase/migrations
npm run db:env     # write .env.local from local Supabase
npm run db:types   # regenerate lib/supabase/database.types.ts
```

## Code layout

- `app/`: routes and pages (Next.js 16 App Router, Cache Components on). This Next version differs from older training data; check `node_modules/next/dist/docs/` before using an API (see AGENTS.md). Middleware is called `proxy` in this version.
- `lib/config.ts`: `APP_NAME`, `IMPORT_MODEL`, `SCREEN_MODEL`, `AGENT_MODEL`, `GUEST_MODEL`, efforts, and the dated switches (guest launch, app pause $8 then $7, evals). Limits are read only through `limitsFor()` in `lib/agent/limits.ts`, the one place to add paid plans later. AI cost per trip and organizer: `/admin` (gated by `ADMIN_USER_IDS`), `lib/admin/costs.ts`.
- Guest mode: `app/try/` (the guest chat and the claim page after sign-in), `lib/agent/guest.ts` (the guest planner loop and its draft-only tools), `lib/guest/` (draft, encrypted contacts cookie, session, guest budget). Spec: `docs/specs/guest-planner.md`.
- `lib/messaging/`: inbound iMessage handling (STOP, identity by phone, invite-list joins, group filter). The webhook is `app/api/channels/imessage/route.ts`.
- `lib/agent/`: the chat agent (context block, tools, loop in `run.ts`, prompt loader). Tests use a scripted model; e2e uses the mock API in `e2e/mock-anthropic.ts`. The planner playbook (`docs/agent/planner-playbook.md`, versioned) is appended to the reply and guest prompts; every reply passes through `lib/agent/mask.ts`. Flight links: `lib/links/flights.ts` (Google Flights, nothing paid). Stay searches and pasted listings: `lib/links/lodging.ts`, `lib/core/listings.ts` (Quorum never books; listings keep only site and id). A trip's planning details (candidates, season, group size, origins, vibe, must-dos) are `trips.plan` (`lib/trips/plan.ts`). Preference memory (home airports, dietary, activities, rooming reused on the next trip and said once): `lib/core/preferences.ts`, pure rules in `lib/profile/preferences.ts`. Anonymous learning (PR D): hooks in `lib/learning/signals.ts` call narrow database functions (no group, person or trip IDs in totals; organizers can opt out on the profile); similar-trip patterns (3+ rule) in `lib/learning/patterns.ts`; "Would you go again?" in `lib/core/went-again.ts`. Product metrics on /admin: pure math in `lib/admin/metrics.ts`, reads in `lib/admin/metrics-report.ts`; trips are real by default, internal only by the PM's switch, a "test" name, or the PM alone after 7 days. Monthly note: /admin/learning-note, saved under `docs/learned/`. The fake door is `fakeDoor()` in `lib/config.ts`, off unless `FAKE_DOOR=on`. Points coach (PR E, `docs/specs/points-coach.md`): data file `lib/points/data/points.json` (sources and last-checked dates), pure rules `lib/points/coach.ts`, people's own cards and balances `lib/core/points.ts`, the organizer's yes/no view `lib/points/group.ts`, award links `lib/links/awards.ts`, chat tool `lib/agent/points-tool.ts`. Cards and balances are set on the web profile only and never shown to others.
- `evals/`: the eval set and graders (`npm run eval`, real API, needs `ANTHROPIC_API_KEY`; `EVAL_PATH=full` adds signed-in cases and needs the local stack). CI: `.github/workflows/evals.yml`, by label or by hand in January, automatic from Feb 1, $1 a month.
- `lib/core/`: the actions both front doors call. Each takes an `Actor` (user ID plus a Supabase client signed in as that user), so RLS applies. Never pass the secret-key client to a core action.
- `lib/supabase/`: Supabase clients (server with user session, browser, anonymous).
- `lib/providers/`: one adapter per external vendor. Calendar: `lib/providers/calendar/` (Google with a recording fake via `CALENDAR_FAKE=1`, iCal with an SSRF guard).
- `lib/flights/objective.ts`: the pure group flight objective. Flight search: `lib/providers/flights/` (fake via `FLIGHTS_FAKE=1`; Duffel is a stub that never calls out). Maps: `lib/providers/maps/` chosen by `MAPS_PROVIDER`, with the per-trip cache and daily cap in `lib/maps/trip-area.ts`. Weather: `lib/providers/weather/openmeteo.ts`.
- Money: `lib/ledger/balances.ts` (pure splits and settle-up), `lib/payments/links.ts` (the one file for Venmo, Cash App and PayPal.me link formats), `lib/core/money.ts`, Splitwise adapter in `lib/providers/splitwise/` (fake via `SPLITWISE_FAKE=1`) with sync in `lib/splitwise/sync.ts`.
- Reminders: `lib/reminders/` (pure plan and quiet hours by profile time zone or area code; `run.ts` is the daily job at `/api/cron/reminders`, texting only people with a 1:1 iMessage thread). Itinerary: `lib/core/itinerary.ts`. Ride and restaurant links: `lib/links/outings.ts`.
- `lib/availability/solver.ts`: the pure date-window solver. `lib/calendar/`: token encryption, day rows, server-side sync (titles never stored), the .ics feed.
- `supabase/migrations/`: the schema, as SQL migrations.
- `tests/unit/`: Vitest. `tests/db/`: Vitest against local Supabase (RLS and core actions; `npm run test:db`). `e2e/`: Playwright.
