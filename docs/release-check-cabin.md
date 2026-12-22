# Release check: cabin trip (Jan 29 to 31)

Status: ready for PM review. Nothing goes to `main` until the PM approves the merge, which must happen before Jan 8 (the Sendblue line starts that day). Merging pull request 1 into `main` does two things at once: the "Apply migrations" workflow builds the schema in `quorum-prod`, and Vercel deploys the app to the production URL.

## 1. Production environment variables

Set these in Vercel > Settings > Environment Variables, **Production** only, before the merge. Values never go in chat. After the deploy, `/api/health` is off in production, so check the Vercel deployment's runtime logs for a "config problems" line instead (the same check runs at startup).

| Variable | Production value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `quorum-prod` project URL | Exactly `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `quorum-prod` publishable key | |
| `SUPABASE_SECRET_KEY` | `quorum-prod` secret key | Sensitive |
| `ANTHROPIC_API_KEY` | Same key as Preview | Spend limit stays $10 in the console |
| `CRON_SECRET` | New value from `openssl rand -hex 32` | Required in production; the config check flags it if missing |
| `CALENDAR_TOKEN_KEY` | New value from `openssl rand -base64 32` | Seals calendar and Splitwise tokens. Never reuse the Preview one. Changing it later disconnects everyone's calendars |
| `MESSAGING_GROUP_MODE` | `direct` | Switch to `group` only if the Jan 5 group test passes |
| `MESSAGING_API_KEY_ID`, `MESSAGING_API_SECRET`, `MESSAGING_FROM_NUMBER`, `MESSAGING_WEBHOOK_SECRET` | From the paid Sendblue line, Jan 8 | All four or none. Reminders and texting turn on when these are set |
| `MAPS_PROVIDER` | `geoapify` | |
| `GEOAPIFY_API_KEY` | A second free Geoapify key | Separate from Preview so testing can't use up production's 3,000 daily requests |
| `SPLITWISE_CLIENT_ID`, `SPLITWISE_CLIENT_SECRET` | From a production Splitwise app | Optional. A Splitwise app has one callback URL, so production needs its own registration (section 6) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Leave unset | See decision 1 below |

Must **not** be set in Production: `CALENDAR_FAKE`, `FLIGHTS_FAKE`, `SPLITWISE_FAKE`, `GEOAPIFY_BASE_URL`, `OPEN_METEO_BASE_URL`, `ANTHROPIC_BASE_URL` and `MESSAGING_API_BASE_URL` (the config check flags each of these), plus `DUFFEL_ACCESS_TOKEN` and `GOOGLE_MAPS_API_KEY` (paid vendors, not approved).

Supabase `quorum-prod`, if not already done from the setup checklist: Authentication > URL Configuration (site URL and redirect URL set to the production URL), custom SMTP with the Gmail app password, email rate limit 100 an hour, OTP length 6, and the sign-in code template.

Sendblue, Jan 8: point the line's webhook at `https://<production URL>/api/channels/imessage` with the same secret as `MESSAGING_WEBHOOK_SECRET`. The free sandbox stays on Preview.

## 2. Migration plan

- Production is empty today, so the first push applies all 17 migrations in order to a fresh database. Staging has had the same files applied by the same workflow on every push, so they're known to apply cleanly to a hosted project.
- What runs: `.github/workflows/migrate.yml` on push to `main`, `supabase db push` against `SUPABASE_PROD_REF`. It needs the `SUPABASE_PROD_REF` and `SUPABASE_PROD_DB_PASSWORD` repository secrets; without them it skips quietly, so confirm they exist before merging.
- Order on merge day:
  1. Confirm CI is green on the branch head and the PM's preview testing (section 4) is done.
  2. Confirm the production variables in section 1 (Sendblue's can wait for Jan 8).
  3. Merge pull request 1. Watch the "Apply migrations" run reach "Push migrations to production" and succeed.
  4. Watch the Vercel production deployment finish. It may build before the migration finishes; if the first pages error, redeploy once the migration run is green.
  5. Run the smoke test (section 4, part A) on the production URL.
- After launch, every migration is additive (new tables and columns, no drops or renames), so the app version before a migration still works against the schema after it. Keep it that way through the trip.

## 3. Rollback plan

- **App:** Vercel > Deployments > the previous production deployment > Instant Rollback. Takes under a minute and needs no code change. Before the first launch there's no previous good deployment, so the fallback is the web app on Preview (staging data) or pausing invites.
- **Database before real use:** if the first migration fails or leaves production broken before anyone signs up, reset `quorum-prod` (Database > reset, or delete and recreate the free project, then update the two secrets) and rerun the workflow. Nothing is lost because there's no data.
- **Database after real use:** migrations are forward-only. Supabase's free plan has no point-in-time recovery, so before any later migration to production, take a dump with the free CLI: `npx supabase db dump --linked -f backup.sql` (and `--data-only` for data), stored outside the repo. A bad migration is fixed by a new migration that undoes it, not by restoring, unless data was damaged.
- **Texting:** remove the four `MESSAGING_*` variables in Production and redeploy. All texting stops (replies, reminders), and the web app keeps working.
- **Reminders only:** delete the `/api/cron/reminders` entry in `vercel.json` and deploy, or clear the deadlines on the trip page.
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
8. Splitwise: add `SPLITWISE_FAKE=1` to Vercel Preview and redeploy to try it with the test fake (or register the app, section 6). Then "Connect your Splitwise" on both accounts and "Send costs to Splitwise" as the organizer. Without either, the Splitwise box doesn't show.

**C. Bookings (5 minutes)**
9. In web chat, as the organizer, paste a real Airbnb, Resy or airline confirmation email. Check the one-line read-back, reply with a correction ("make it 7 people"), then YES. It shows on the trip page. The confirmation code shows only to organizers.
10. Paste the same into "Import a booking" on the web to compare.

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

## 5. Decisions for the PM before the merge

1. **Google Calendar in production.** Google limits an unverified app with calendar access to 100 test users you add by email, and verification takes weeks. Options: (a) leave Google off in production for the cabin trip; people add an iCal link or mark days by hand or by text (recommended, no work); (b) keep the app in testing mode and add each of the 24 people's Google emails as test users (works, but each person sees an "unverified app" warning).
2. **Reminder fallback for people who haven't texted.** The plan said "otherwise email". Supabase's email only sends sign-in codes, so there's no free mail sender in the stack. Today, people who haven't texted see their deadlines on the trip page's "Coming up" card and get nothing sent. Options: (a) keep it that way (recommended for the cabin trip, since everyone onboards by text); (b) send reminder emails through the same Gmail account with its app password, free up to 500 a day, about half a day of work.
3. **Consent drafts.** The two message drafts in `docs/specs/consent-model.md` need word-for-word approval before Wave 5 builds them, but they don't block this merge (invites and Nudge stay off).

## 6. Setup items for the PM

- Splitwise (free): sign in at secure.splitwise.com/apps, "Register your application". Name it after the app, homepage the production URL, callback `https://<production URL>/api/splitwise/callback`. Copy the consumer key and secret into Vercel Production as `SPLITWISE_CLIENT_ID` and `SPLITWISE_CLIENT_SECRET`. For Preview, register a second app with callback `https://trip-planner-git-claude-loving-darwin-0qgch0-quorum22.vercel.app/api/splitwise/callback`, add its pair under Preview, and remove `SPLITWISE_FAKE` there.
- A second free Geoapify key for production (myprojects.geoapify.com > new project).
- New `CRON_SECRET` and `CALENDAR_TOKEN_KEY` for production.
- Confirm the `SUPABASE_PROD_REF` and `SUPABASE_PROD_DB_PASSWORD` repository secrets exist.
