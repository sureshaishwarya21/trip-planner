# Release check: cabin trip (Jan 29 to 31)

Status: the PM approved the merge on Dec 22, with production set up as in section 1. The production URL is `https://quorumtrips.vercel.app`; `trip-planner-bay-delta.vercel.app` redirects to it. Every link the app builds (sign-in links in texts, invite links, the calendar feed, the Google callback) uses `APP_URL`, so it can't drift to the other domain. Merging pull request 1 into `main` does two things at once: the "Apply migrations" workflow builds the schema in `quorum-prod`, and Vercel deploys the app to the production URL.

## 1. Production environment variables

Set these in Vercel > Settings > Environment Variables, scoped to **Production** only, before the merge. Values never go in chat. `/api/health` is off in production, so after the deploy check the Vercel deployment's runtime logs: the app logs one "Configuration problems: ..." line at startup if anything below is wrong or missing, and nothing if it's all fine.

| # | Variable | Where it comes from | Notes |
| --- | --- | --- | --- |
| 1 | `NEXT_PUBLIC_SUPABASE_URL` | Supabase > `quorum-prod` > Project Settings > API > Project URL | `https://<ref>.supabase.co` |
| 2 | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase > `quorum-prod` > Project Settings > API Keys > Publishable key | Not secret |
| 3 | `SUPABASE_SECRET_KEY` | Supabase > `quorum-prod` > Project Settings > API Keys > Secret key | Secret. Must be prod's, never staging's |
| 4 | `ANTHROPIC_API_KEY` | Anthropic Console > Settings > API Keys (the same key Preview uses is fine) | Secret. The $10 spend limit stays on in the console |
| 5 | `CRON_SECRET` | You make it: `openssl rand -hex 32` | Secret. Vercel sends it with both daily jobs. Flagged if missing |
| 6 | `CALENDAR_TOKEN_KEY` | You make it: `openssl rand -base64 32`. New, not Preview's | Secret. Seals Google connections, iCal links and Splitwise tokens. Changing it later disconnects them |
| 7 | `MESSAGING_GROUP_MODE` | Type `direct` | Not secret. Change to `group` only if the Jan 8 group test passes |
| 8 | `MAPS_PROVIDER` | Type `geoapify` | Not secret |
| 9 | `GEOAPIFY_API_KEY` | myprojects.geoapify.com > new project for production > API key | Secret. Separate from Preview's so testing can't use up production's 3,000 daily requests |
| 10 | `SPLITWISE_CLIENT_ID` | Leave unset. Splitwise is off in production (PM, Dec 22): registering an app needs a paid Splitwise Pro account | With 10 and 11 unset, the Splitwise box and connect link don't show, and the startup check is fine |
| 11 | `SPLITWISE_CLIENT_SECRET` | Leave unset, as above | If it's ever turned on: set 10 and 11 together or neither |
| 12 | `MESSAGING_API_KEY_ID` | Sendblue dashboard > API keys, on the paid line (Jan 8) | Not secret |
| 13 | `MESSAGING_API_SECRET` | Same page | Secret |
| 14 | `MESSAGING_FROM_NUMBER` | Sendblue dashboard: the paid line's number, as `+1...` | Not secret |
| 15 | `MESSAGING_WEBHOOK_SECRET` | You make it: `openssl rand -hex 32`, and paste the same value as the receive webhook's secret in Sendblue | Secret. Set 12 to 15 together on Jan 8; with any missing, texting and reminders stay off |
| 16 | `GOOGLE_CLIENT_ID` | Google Cloud > `Quorum` > Google Auth Platform > Clients > `quorum-web` (see `docs/google-calendar-setup.md`) | Not secret. Ends in `.apps.googleusercontent.com` |
| 17 | `GOOGLE_CLIENT_SECRET` | Same client's page | Secret. Set 16 and 17 together |
| 18 | `CONTACT_EMAIL` | The Gmail account that sends sign-in codes | Not secret. Shown on /privacy and /terms; Google checks those pages for the published calendar app |
| 19 | `APP_URL` | `https://quorumtrips.vercel.app` exactly, no trailing path | Not secret. The base for every link the app builds. Without it, links use whichever domain Vercel reports as the production URL, and the startup check flags it |

Leave these unset in Production:

- `MESSAGING_WEBHOOK_SECRET_HEADER`: defaults to `sb-signing-secret`. Set it only if the sandbox test showed Sendblue uses a different header.
- `CALENDAR_FAKE`, `FLIGHTS_FAKE`, `SPLITWISE_FAKE`, `GEOAPIFY_BASE_URL`, `OPEN_METEO_BASE_URL`, `ANTHROPIC_BASE_URL`, `MESSAGING_API_BASE_URL`: test settings; the startup check flags each one.
- `FLIGHTS_PROVIDER`, `DUFFEL_ACCESS_TOKEN`, `GOOGLE_MAPS_API_KEY`: paid vendors, not approved.

Vercel sets `VERCEL_ENV` itself; don't add it.

Production setup (PM, Dec 22):

- [x] Vercel Production: every variable above except 12 to 15 (Sendblue, Jan 8) and 10 to 11 (Splitwise, off), plus `WAITLIST_HASH_SALT`. `WAITLIST_HASH_SALT` is also on Preview.
- [x] Vercel Production: `APP_URL` = `https://quorumtrips.vercel.app` (row 19), then redeploy. Check `https://quorumtrips.vercel.app/api/health` shows `"base_url": "https://quorumtrips.vercel.app"` and `"problems": []`.
- [x] PM production check, Dec 22: a fresh email got a 6-digit code from the Quorum Gmail and landed on quorumtrips; Google Calendar connected after the unverified-app screen.
- [x] Domains: `quorumtrips.vercel.app` is the production domain; `trip-planner-bay-delta.vercel.app` redirects to it.
- [x] GitHub secrets: `SUPABASE_PROD_REF`, `SUPABASE_PROD_DB_PASSWORD`, and `SUPABASE_ACCESS_TOKEN` (one token covering staging and `quorum-prod`).
- [x] Google: published In production, branding links and authorized domain on quorumtrips, redirect URI `https://quorumtrips.vercel.app/api/calendar/google/callback`, scopes `calendar.freebusy` and `calendar.events.readonly`.
- [x] Supabase `quorum-prod` auth: Site URL `https://quorumtrips.vercel.app`, redirect URL `https://quorumtrips.vercel.app/**`, Gmail custom SMTP, email templates copied from staging, Secure email change off.
- [x] Supabase `quorum-prod`, Authentication > Rate Limits: rate limit for sending emails `100` per hour (24 people joining at once exceeds the default).
- [x] Supabase `quorum-prod`, Authentication > Sign In / Providers > Email: Email OTP Length `6`, Email OTP Expiration `3600`. With the default length, codes won't fit the 6-digit field.
- [x] Supabase `quorum-prod`, Emails > Templates: all three (Confirm signup, Magic Link, Change Email Address) have the subject `Your sign-in code` and the template from `supabase/templates/sign-in-code.html`.

Sendblue, Jan 8: point the line's webhook at `https://quorumtrips.vercel.app/api/channels/imessage` with the same secret as `MESSAGING_WEBHOOK_SECRET`. The free sandbox stays on Preview.

## 2. Migration plan

- Production is empty today, so the first push applies all 17 migrations in order to a fresh database. Staging has had the same files applied by the same workflow on every push, so they're known to apply cleanly to a hosted project.
- What runs: `.github/workflows/migrate.yml` on a push to `main` that touches `supabase/migrations/` (the merge does), running `supabase link` and `supabase db push` against `SUPABASE_PROD_REF`. It needs three repository secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROD_REF` and `SUPABASE_PROD_DB_PASSWORD`. Without them it **skips and still shows green**, so confirm they exist before merging (GitHub > Settings > Secrets and variables > Actions) and read the run's log afterwards.
- Order on merge day:
  1. Confirm CI is green on the branch head and the PM's preview testing (section 4) is done.
  2. Confirm the production variables in section 1 (Sendblue's can wait for Jan 8).
  3. Merge pull request 1. Open the "Apply migrations" run on `main`: the job must be named "Push migrations to production", its log must not say "skipping", and the `db push` step must list the 17 migrations. If it skipped, add the secrets and rerun it from Actions > Apply migrations > Run workflow on `main`.
  4. Watch the Vercel production deployment finish. It may build before the migration finishes; if the first pages error, redeploy once the migration run is green.
  5. Run the smoke test (section 4, part A) on the production URL.
- After launch, every migration is additive (new tables and columns, no drops or renames), so the app version before a migration still works against the schema after it. Keep it that way through the trip.

## 3. Rollback plan

- **App:** Vercel > Deployments > the previous production deployment > Instant Rollback. Takes under a minute and needs no code change. Before the first launch there's no previous good deployment, so the fallback is the web app on Preview (staging data) or pausing invites.
- **Database before real use:** a failed `db push` leaves the migrations after the failing one unapplied; fix forward with a commit and rerun. If production is left in a bad state before anyone signs up, wipe it with `npx supabase link --project-ref <prod ref>` then `npx supabase db reset --linked` (drops everything and reapplies all migrations), or delete and recreate the free project and update the three Supabase variables in Vercel and the two `SUPABASE_PROD_*` secrets. Nothing is lost because there's no data yet.
- **Database after real use:** migrations are forward-only. Supabase's free plan has no point-in-time recovery, so before any later migration to production, take a dump with the free CLI: `npx supabase db dump --linked -f backup.sql` (and `--data-only` for data), stored outside the repo. A bad migration is fixed by a new migration that undoes it, not by restoring, unless data was damaged.
- **Texting:** remove the four `MESSAGING_*` keys (12 to 15) in Production and redeploy; Vercel only applies variable changes to new deployments. All texting stops (replies and reminders), and the web app keeps working.
- **Reminders only:** remove the `/api/cron/reminders` entry from `vercel.json` with a commit to `main` (this needs your approval like any other merge).
- **A vendor misbehaving:** Splitwise and maps each turn off by removing their variables; the pages say the feature isn't set up.

## 4. Test list for the PM

On the preview (`https://trip-planner-git-claude-loving-darwin-0qgch0-quorum22.vercel.app`), with two accounts (yours as organizer, a second email or phone as a friend). Part A is also the production smoke test.

**A. Smoke (5 minutes)**
1. Sign in with an email code. Create a group and copy the invite link.
2. Open the invite link in a private window, sign in as the friend, and approve the join from the organizer.
3. Start a trip with dates. Both accounts see the trip page.

**B. Money (10 minutes)**
4. As the organizer, open Costs, save a Venmo username, and add a $600 cost split between both of you.
5. As the friend, add an $80 cost. The friend sees "You owe ... $260.00" and a "Pay with Venmo" button. On a phone, tap it: Venmo should open with $260.00 and the trip name filled in. Back in the app, answer "Yes, I paid". Both sides show square.
6. As the organizer, Undo that payment, then "Mark paid" it yourself.
7. Try "I'm paying for" (cover the friend) and "Cover part of the trip" and check the balances change as you'd expect.
8. Splitwise (Preview only; it's off in production, and pay links plus mark-as-paid are the cabin trip's payment path): keep `SPLITWISE_FAKE=1` in Vercel Preview. Then "Connect your Splitwise" on both accounts and "Send costs to Splitwise" as the organizer. Without either, the Splitwise box doesn't show.

**C. Bookings (5 minutes)**
9. In web chat, as the organizer, paste a real Airbnb, Resy or airline confirmation email. Check the one-line read-back, reply with a correction ("make it 7 people"), then YES. It shows on the trip page. The confirmation code shows only to organizers.
10. Paste the same into "Import a booking" on the web to compare.

**C2. Google Calendar (Preview uses the fake; the real check is on Production after the merge)**
- On Preview: Profile > Connect Google Calendar connects to the fake straight away, and the Dates tab shows made-up busy days.
- After the merge, on Production, once: connect your own Google account, tap through the unverified-app screen, and check the Dates tab shows your real busy days (section 6 of `docs/google-calendar-setup.md`).

**D. Around the trip (5 minutes)**
11. With a stay booked, the "Out and about" card's Uber link opens Uber with the stay as the destination; change the day and party size and open the OpenTable and Resy links.

**E. Reminders (5 minutes)**
12. As the organizer, open "Coming up" > Set deadlines, and set "Book flights by" to two days from today. The friend sees "Book your flight" and can tap "I booked my flight".
13. Texted reminders need the Sendblue sandbox on Preview and a friend who has texted the sandbox number. With those, a reminder arrives at about 11:17am Pacific the day the job runs. Reply BOOKED or PAID and check the trip page updates.
14. On Profile > Texts, set a time zone, then set it back to "Use my phone's area code".

**F. Plan (5 minutes)**
15. As the organizer, open Plan > "Draft a plan" (uses Claude, a few cents). As the friend, thumbs-up an item and suggest one. As the organizer, "Add to plan" on one item. Subscribe to the trip calendar from the trip page and check the item appears.

**G. Phone width**
16. Repeat steps 4, 5 and 12 on a phone.

Anything that fails: tell me the step number and what you saw.

## 5. Decisions (PM, Dec 22)

1. **Google Calendar is on in production** (PM, Dec 22, replacing the earlier "off"). The Google app is published In production without verification: everyone sees Google's unverified-app screen, there's no test-user list or 7-day reconnect, and Google caps it at 100 users; Preview stays on the fake so testers don't count. It asks for free/busy only, plus read-only events for people who turn on the smarter read; titles are never stored. Setup and the exact redirect URIs are in `docs/google-calendar-setup.md`. iCal links and texting free days stay as the backup.
2. **No email reminders.** After Sendblue is live, everyone starts by texting Quorum, so everyone who needs a reminder can get one by text. People who haven't texted still see their deadlines on the trip page.
3. **Consent texts** use the PM's templates with YES / MAYBE / NO; they don't block this merge (invites and Nudge stay off).
4. **Stripe** stays a write-up only.

## 6. Setup items for the PM

- Splitwise: on hold. Registering an app needs a paid Splitwise Pro account, so production runs without it. Keep `SPLITWISE_FAKE=1` in Vercel Preview so the code stays tested. Turning it on later would need the PM's cost approval first.
- Google Calendar: follow `docs/google-calendar-setup.md` (publish the app, add the production redirect URI, put the client ID and secret in Production only, keep `CALENDAR_FAKE=1` on Preview).
- A second free Geoapify key for production (myprojects.geoapify.com > new project).
- New `CRON_SECRET` and `CALENDAR_TOKEN_KEY` for production.
- Confirm the `SUPABASE_PROD_REF` and `SUPABASE_PROD_DB_PASSWORD` repository secrets exist.
