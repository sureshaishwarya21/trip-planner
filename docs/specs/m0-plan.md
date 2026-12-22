# M0 implementation plan

Status: approved by PM on 2026-12-04. Builds against the approved spec in `docs/specs/m0.md`.

## Approved decisions (2026-12-04)

1. Profile data is split into one table per visibility tier (`profiles`, `profile_details`, `profile_private`), with tests proving each tier field by field.
2. Import uses `claude-opus-5-5` at low effort, held in the single model config constant.
3. Confirmation codes are visible to organizers only (`trip_booking_codes`).
4. Two Supabase projects, staging and production. Previews never touch production data.
5. The gap fixes in section 2 are approved: the daily keep-alive job, the model returns amount plus currency and tested code converts to minor units (including zero-decimal currencies like JPY), and there's no separate users table.
6. The PM provides the domain by Dec 10. Production launch target is Dec 13, with Dec 21 as the hard backup. Import is the top priority if anything slips.

Section 1 below is kept as the record of the options considered.

## 1. Decisions I need from you

These change the schema or the build, so I'd like answers before step 3. Each has my recommendation first.

1. **How profile visibility is enforced.** Postgres row-level security works on rows, not columns, and the spec has three visibility tiers (all members, organizers, the person only). Options:
   - **Split tables by tier (recommended).** `profiles` holds member-visible fields, `profile_details` holds organizer-visible fields (phone, budget, visa note, citizenship), and `profile_private` holds owner-only fields (birth year). Loyalty and cards are already their own owner-only tables. Each table gets a simple RLS policy, and the RLS tests prove every tier. The cost is that saving a profile touches up to three tables.
   - **One table, read through database functions.** The base table is owner-only, and a function returns each member's profile with only the columns the caller may see. This keeps one table but moves the security into function code that's easier to get wrong and harder to test exhaustively.
2. **Claude model for import.** The import call is a short extraction (a few thousand tokens), so cost is under about a cent per import on any current model. The tradeoff is accuracy on messy emails against how long the organizer waits on their phone. The name lives in one constant, so switching is a one-line change.
   - **`claude-opus-5-5` at low effort (recommended):** the most accurate current model. Cost is irrelevant at our volume, and low effort keeps the wait reasonable.
   - **`claude-sonnet-5-5`:** a bit faster, slightly less robust on long, messy confirmation emails.
   - **`claude-haiku-5-5`:** fastest and cheapest. This follows the PRD's line about using a smaller model for parsing, but it's the most likely to miss fields in long emails.
3. **Who sees booking confirmation codes.** With an Airbnb or hotel confirmation code and the guest's name, someone can often view or change the reservation. With 24 people and a forwardable invite link, I'd show confirmation codes to organizers only and show everything else about a booking to all members.
4. **Preview environment.** Vercel preview deployments need a database. I recommend two Supabase projects, `quorum-staging` for previews and `quorum-prod` for the real trip, both on the free tier, so testing on a preview link can't touch the cabin trip's data. The alternative is one project shared by previews and production, which is simpler but means test accounts and test groups live next to real ones.

## 2. Things in the spec I think are wrong or missing

1. **There's no separate `users` table.** Supabase already keeps one row per person in `auth.users` (id, email). A second `public.users` table would duplicate it and drift. Every table references `auth.users(id)` directly, and the display name lives on `profiles`.
2. **Money from the model.** The spec asks the model for "total lodging cost in cents." Models can slip when multiplying by 100, and the PRD says deterministic code handles money. I'll ask the model for the amount exactly as written (for example "4,200.00") plus the currency code, and convert to integer minor units in tested code that knows each currency's decimal places (so ¥50,000 doesn't become 5,000,000). The organizer still sees and edits the final number before confirming.
3. **Dates without a year.** "Jan 29 to 31" has no year. I'll give the model today's date and tell it to pick the next occurrence, and the review form makes the year obvious so the organizer can fix it.
4. **Supabase's built-in email is test-only.** As far as I know, the built-in sender only delivers to people on the Supabase project's team and is rate-limited to a few emails an hour. That's fine for us testing, but none of the 24 cabin-trip friends can sign in until Resend is switched on. **The Dec 21 date depends on having the domain by about Dec 17**, which gives a few days for DNS verification and one real end-to-end test.
5. **Free Supabase projects pause after about a week without activity.** The quiet stretch between Dec 21 and the trip in late January is exactly when that would happen. I'll add a daily Vercel cron job that runs one trivial query to keep the project awake. It's free and needs no new vendor. The other fix is Supabase Pro at about $25 a month.
6. **Measuring the PRD's 48-hour profile metric.** I'll store `completed_at` on the profile the first time it becomes complete, and `joined_at` on membership. That gives you the PRD's "finished a profile within 48 hours" number with one query, at no extra build cost. Playwright can't measure the three-minute target with real people, so the e2e test checks that the minimum path is short (three required fields, no extra screens) and records how long the scripted run takes.
7. **Account deletion and bookings.** Bookings an organizer created belong to the trip, so deleting that organizer's account keeps the bookings and clears `created_by`.
8. **A second booking only adds booking fields.** When an organizer pastes a car rental, the extracted trip name and destination are ignored. Only the booking's own fields are saved, consistent with "never changes the trip."
9. **The import endpoint needs limits.** Only organizers can call it, input is capped at 20,000 characters, and I'll ask you to set a monthly spend cap on the Anthropic account. The pasted text is untrusted, but the model has no tools and its output is forced into a fixed schema the organizer reviews, so a malicious paste can at worst fill in wrong fields.

## 3. Schema

All of it is written as Supabase migrations in `supabase/migrations/`. Every table has RLS enabled with no default access. Helper functions (`is_group_member(group_id)`, `is_group_organizer(group_id)`, `shares_group_with(user_id)`, `is_organizer_with(user_id)`) are `security definer`, `stable`, and covered by tests, so policies stay one line each.

| Table | Columns | Who can read | Who can write |
|---|---|---|---|
| `profiles` | `user_id` (pk, references `auth.users`, cascade), `display_name`, `home_airports text[]` (each `^[A-Z]{3}$`), `birth_month`, `birth_day`, `ski` (enum none/ski/snowboard/both), `activities text[]`, `dietary text[]`, `dietary_note`, `completed_at`, `updated_at` | Self, and anyone who shares a group | Self |
| `profile_details` | `user_id` (pk), `phone`, `citizenship_country` (ISO 3166 alpha-2), `visa_note` (max 500 chars), `budget_comfort` (enum low/medium/high) | Self, and organizers of any group the person is in | Self |
| `profile_private` | `user_id` (pk), `birth_year` | Self | Self |
| `loyalty_accounts` | `id`, `user_id`, `program`, `balance integer >= 0`, `as_of date` | Self | Self |
| `cards_held` | `id`, `user_id`, `product`, unique (`user_id`, `product`) | Self | Self |
| `groups` | `id`, `name`, `invite_token` (random 128-bit, url-safe), `created_by`, `created_at` | Members (the token itself only to organizers, through a separate function) | Organizers, through functions |
| `group_members` | `group_id`, `user_id` (pk together), `role` (enum organizer/member), `joined_at` | Members of that group | Through functions only |
| `group_removals` | `group_id`, `user_id` (pk together), `removed_by`, `removed_at` | Organizers of that group | Through functions only |
| `trips` | `id`, `group_id` (cascade), `name`, `entry_mode` (enum new/imported), `status` (enum draft/dates_locked/booked/done), `rough_idea`, `destination`, `start_date`, `end_date`, `created_by`, timestamps. Check: `end_date >= start_date`; `status = 'dates_locked'` requires both dates | Group members | Organizers |
| `trip_members` | `trip_id`, `user_id` (pk together), `rsvp` (enum in/out/maybe), `updated_at`. No row means no answer | Group members | Self, for their own row |
| `trip_bookings` | `id`, `trip_id` (cascade), `kind` (enum lodging/car/flight/activity/other), `name`, `address`, `start_date`, `end_date`, `total_cost_minor bigint`, `currency char(3)`, `bedrooms`, `beds`, `max_guests`, `check_in_time`, `check_out_time`, `notes`, `created_by` (set null on delete), `created_at` | Group members | Organizers |
| `trip_booking_codes` | `booking_id` (pk, cascade), `confirmation_code` (only if decision 3 goes my way) | Organizers | Organizers |

The `profiles` columns listed assume decision 1 goes my way. `completed_at` is set by a trigger the first time display name, at least one airport, and citizenship country are all filled.

Multi-step operations run as Postgres functions so they're atomic and do their own permission checks:

- `join_group(token)`: refuses if the token doesn't match, or if a `group_removals` row exists for the caller, and is a no-op if already a member.
- `regenerate_invite(group_id)`, `promote_member(group_id, user_id)`, `remove_member(group_id, user_id)` (members only, never organizers; also deletes their trip RSVPs in that group), `readd_member(group_id, user_id)` (deletes the removal row and restores membership).
- `leave_group(group_id)`: blocked for a sole organizer.
- `delete_group(group_id, typed_name)`: the name must match.
- `group_delete_impact(group_id)`: returns the trip and member counts shown on the confirmation screen.
- `prepare_account_deletion()`: blocks if the caller is any group's only organizer. The auth user itself is then deleted through the Supabase admin API in one server-only module, the only place the service-role key is used.

## 4. Routes and pages

Everything is mobile first, built with server components and server actions, using the signed-in user's session so RLS applies to every query.

| Path | What it does |
|---|---|
| `/` | Signed out: what Quorum is, plus sign-in. Signed in: my groups. |
| `/sign-in` | Email entry, then a "check your email" screen with a 6-digit code box. Carries a `next` path, accepted only if it's a relative path on our site. |
| `/auth/callback` | Route handler that finishes the magic-link sign-in and redirects to `next`. |
| `/join/[token]` | Signed out: sends you to sign-in with `next` set back here. Signed in: calls `join_group`, then goes to your profile if it's incomplete, otherwise to the group. A removed person sees "ask an organizer to add you back." |
| `/profile` | The profile form, saving each field as you go. Airport autocomplete from a static IATA list bundled in the app. |
| `/account` | Delete account, with the sole-organizer block explained. |
| `/groups/new` | Create a group. |
| `/groups/[groupId]` | Trips list and a members summary. |
| `/groups/[groupId]/members` | Member list with completion status. For organizers: invite link (copy, regenerate), promote, remove, and a removed list with re-add. |
| `/groups/[groupId]/members/[userId]` | One member's profile, showing exactly the fields the viewer is allowed to see. |
| `/groups/[groupId]/settings` | Leave the group; for organizers, delete it (shows the impact, then asks you to type the name). |
| `/groups/[groupId]/trips/new` | The one question: plan a new trip, or bring in one that's planned. |
| `/groups/[groupId]/trips/new/plan` | Name and rough idea, saved as a draft. |
| `/groups/[groupId]/trips/new/import` | Paste box, then a review form with "not found" markers, then confirm. |
| `/trips/[tripId]` | Trip details, bookings, my RSVP buttons, and counts for in, out, maybe, and no answer. |
| `/trips/[tripId]/bookings/new` | Paste another booking, review it (with an out-of-dates warning), and confirm. |

`/api/import/extract` is the one API route. It checks that the caller is an organizer, calls `lib/providers/anthropic.ts`, and returns the extracted fields or an empty result with a message. It never stores or logs the pasted text.

Config constants live in `lib/config.ts`: `APP_NAME = "Quorum"` and `CLAUDE_MODEL`.

The Anthropic adapter uses the SDK's structured-output parsing with a Zod schema whose fields are all nullable. The same schema validates the review form. On an API error, a refusal, or output that doesn't parse, the adapter returns the empty result.

## 5. Build order

Each step is its own pull request, merged before the next starts. Dates are the compressed schedule for a Dec 13 production launch.

| # | Contents | Target |
|---|---|---|
| 0 | Scaffold (handoff step 3): Next.js, TypeScript, Tailwind, ESLint, Vitest, Playwright, the Supabase CLI with the local stack, `lib/config.ts`, `.env.example`, README, CI on GitHub Actions, the Vercel deploy and preview URL, and the keep-alive cron | Dec 5 |
| 1 | Auth: magic link plus code, callback, session refresh, `next` handling, signed-out guards | Dec 6 |
| 2 | Schema and RLS for profiles (all tiers), groups, members, removals, and trips, with the helper functions and the full RLS test suite | Dec 7 |
| 3 | Groups and invites: create group, invite link, join flow, regenerate, member list | Dec 8 |
| 4 | Profiles: autosaving form, airport autocomplete, completion logic, completion status on the member list | Dec 9 |
| 5 | Trips and import: entry-mode question, new-trip draft, trip page, RSVP, Anthropic adapter and fixtures, money conversion, review form, confirm, append booking, date warning | Dec 11 |
| 6 | Membership: promote, remove, re-add, leave, delete group, delete account, member profile view | Dec 12 |
| 7 | Launch: switch on Resend with the domain (arrives by Dec 10), phone pass on every screen, the "done means" walkthrough on production | Dec 13 |

Dec 14 to 21 is buffer, with Dec 21 the hard backup. Import moved ahead of membership management because it's the one feature with no substitute for the cabin trip. If something slips, I trim launch polish first, then the member profile view, and never import.

## 6. Testing

- **Unit (Vitest):** completion rules, the `next` redirect guard, money conversion per currency, date-window warning logic, invite URL building, and the import adapter with a mocked SDK across at least three fixtures (an Airbnb-style listing, a hotel confirmation email, and a one-line note) plus three failure cases (API error, refusal, malformed output).
- **Database and RLS (Vitest against local Supabase):** for every table, a member, an organizer, a non-member, and a removed member each try to read and write. Each visibility tier is checked field by field, and each function's refusals are checked (removed person joining, sole organizer leaving or deleting their account, a member promoting someone, a wrong typed name).
- **End to end (Playwright at phone width):** one test per feature's main flow, reading sign-in emails from the local Supabase mail catcher. The final test is the handoff's "done means" path in one run: organizer creates a group, a second account joins from the link and completes a profile, the organizer imports a pasted confirmation with a mocked model response, confirms, and the second account marks themselves in.
- **CI:** every pull request runs lint, typecheck, unit, RLS, and e2e. Merges need all of them green.
- **Security review:** before asking you to merge auth, the schema and RLS, membership, and import, I'll review the diff and list what I checked (open redirects, token handling, RLS coverage on every table, service-role key scope, logging of pasted text).

## 7. What I'll need from you after approval

In order, with exact steps sent once you approve:

1. Nothing for the scaffold itself. I'll use this repo and run Supabase locally.
2. Two Supabase projects (or one, per decision 4), with keys placed in Vercel's environment settings.
3. A Vercel project connected to this repo.
4. An Anthropic API key with a monthly spend cap, placed in Vercel.
5. The Quorum domain by about Dec 17, then a Resend account with that domain verified, and the Resend key entered in Supabase's SMTP settings.
