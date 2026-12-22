# Landing page and scripted preview

Superseded Dec 22, 2026: Try it now now opens the real planner as a guest (`docs/specs/guest-planner.md`), and the waitlist signup is replaced by sign-in. The waitlist table, its entries and its purge job stay. This page is kept as a record.

Approved by the PM on Dec 22. Design source of truth: the PM's landing artifact (`project/Main.dc.html`). Ships on `claude/landing-preview`, merged after the cabin release.

## What it is

The signed-out `/` is one screen: logo, headline, "Try it now", and "Already planning a trip? Sign in". Signed-in routing is unchanged.

"Try it now" opens a scripted text thread on the same page. Every reply is fixed text built in the browser (`app/landing/script.ts`): no model calls, no texts, no server requests, nothing stored or logged. Back or a refresh forgets it.

After the last message comes the waitlist form: a US mobile number, an unticked consent box, and a button. Privacy and Terms links open in a new tab so the thread stays put.

## Storage

- `waitlist_signups`: `phone_e164` (unique), `consented_at`, `consent_text` (the server's own copy, from `lib/waitlist/consent.ts`), `consent_version`, `source = 'landing_preview'`, `created_at`, plus `launch_texted_at` and `launch_replied_at` for the launch rule below.
- `waitlist_attempts`: an HMAC of the caller's IP with `WAITLIST_HASH_SALT`, and the time. Never the IP itself. Rows older than 24 hours are deleted on every attempt and by the daily job.
- RLS is on with no policies, and anon and authenticated have no grants, so no client can read, insert, update or delete. Only `POST /api/waitlist` writes, through service-role functions.
- A duplicate number is a no-op that returns the same success. Nothing from the preview thread is ever sent to the server.

## Spam

A hidden honeypot field, a minimum of 3 seconds between opening the thread and submitting, and 5 attempts per IP per hour. The first two get a normal success and store nothing. No CAPTCHA.

## Retention (PM, Dec 22)

1. Numbers are kept until launch. At launch, each number gets one launch text, and `launch_texted_at` is set. A reply sets `launch_replied_at`. Anyone who hasn't replied within 30 days of the launch text is deleted.
2. Every signup is hard-deleted 12 months after `created_at`, whatever else is true.

`waitlist_purge()` applies both rules and the 24-hour attempt purge. It runs daily from `/api/keep-alive`, which is already a Vercel Cron job authorized with `CRON_SECRET`. It shares that job because the project already has two crons, and a third may not be allowed on the Hobby plan. If keep-alive fails, the purge waits until the next day's run.

Sending the launch text and recording replies isn't built yet. It ships with launch, behind the same STOP list and consent rules as other texts.

## Deleting a number by hand

In the Supabase dashboard for the production project, open SQL Editor and run:

```sql
select public.waitlist_delete('212 555 0123');
```

Any US format works. It returns 1 if the number was deleted, or 0 if it wasn't on the list.

## Environment

- `WAITLIST_HASH_SALT`: any long random string (`openssl rand -hex 32`). Secret. Set it in Vercel for Preview and Production. Without it, the form shows "Something went wrong on our end."
- `CONTACT_EMAIL`: shown on /privacy and /terms.
