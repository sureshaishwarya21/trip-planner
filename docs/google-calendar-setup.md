# Google Calendar setup

Decided by the PM on Dec 22: real Google Calendar in production for the cabin trip, with the Google app published **In production** without verification. Everything here is free. Don't create a billing account: neither the Calendar API nor the OAuth consent screen needs one.

What that means for people connecting:

- Everyone sees Google's "Google hasn't verified this app" screen and taps **Advanced**, then **Go to (app name) (unsafe)**. The profile page tells them to expect it.
- There's no test-user list to fill in, and connections don't expire after 7 days (that only happens while an app is in Testing).
- Google caps an unverified app at 100 users. The cap counts every Google account that ever connects to this Google Cloud project, Preview testers included, and it doesn't reset. The cabin trip's 24 people plus a few testers fit.
- Anyone without Google, or who doesn't want to tap through the warning, adds an iCal link on their profile or texts the days they're free. Those stay as the backup.

## 1. Project

1. Go to console.cloud.google.com and sign in with the Gmail account that sends the sign-in codes (or any account you control).
2. Top bar, project picker, **New project**. Name it `quorum-calendar`. No organization. Create.
3. If Google asks for billing at any point, stop and tell the engineer; it shouldn't.

## 2. Turn on the Calendar API

1. **APIs & Services > Library**, search "Google Calendar API", open it, **Enable**.

## 3. OAuth consent screen

1. **Google Auth Platform** (older consoles: **APIs & Services > OAuth consent screen**).
2. **Branding**: app name is the product name from `lib/config.ts`. Support email and developer contact: your Gmail. App home page: the production URL. Leave the logo empty, because uploading one sends the app to Google's review.
3. **Audience**: user type **External**.
4. **Data access**, add exactly these two scopes and nothing else:
   - `https://www.googleapis.com/auth/calendar.freebusy`: busy or free only. Everyone who connects grants this one.
   - `https://www.googleapis.com/auth/calendar.events.readonly`: event details. Asked for only when someone turns on the smarter read. The app reads titles in memory to judge which events really block a day, and never stores them.
5. **Audience > Publishing status**: click **Publish app** and confirm, so the status reads **In production**. Don't submit for verification. If the console warns that the app needs verification, that's expected: it stays usable, unverified, up to the 100-user cap.

## 4. Client ID and secret

1. **Google Auth Platform > Clients** (older consoles: **APIs & Services > Credentials**) **> Create client**.
2. Application type **Web application**. Name `quorum-web`.
3. **Authorized redirect URIs**, add each exactly, with no trailing slash:
   - Preview: `https://trip-planner-git-claude-loving-darwin-0qgch0-quorum22.vercel.app/api/calendar/google/callback`
   - Production: `https://<production domain>/api/calendar/google/callback`, where the production domain is the `.vercel.app` domain shown in Vercel > Project > Settings > Domains (the one marked Production). The app builds this from Vercel's `VERCEL_PROJECT_PRODUCTION_URL`, so it must be that domain and not a deployment-specific URL.
   - Local, optional: `http://127.0.0.1:3000/api/calendar/google/callback`
4. If the console asks for **Authorized domains** on the Branding page, add the Preview and production hosts (each `.vercel.app` hostname counts as its own domain).
5. Create. Copy the **Client ID** and **Client secret** straight into Vercel (next step). Don't paste them anywhere else.

The Preview URI is tied to this branch's name. A new branch has a new preview address and needs its own redirect URI.

## 5. Vercel environment variables

In Vercel, Project > Settings > Environment Variables. The same client works for Preview and Production, so set the first two in both:

| Variable | Value | Environments | Secret |
| --- | --- | --- | --- |
| `GOOGLE_CLIENT_ID` | the client ID, ends in `.apps.googleusercontent.com` | Preview and Production | no |
| `GOOGLE_CLIENT_SECRET` | the client secret | Preview and Production | yes |
| `CALENDAR_TOKEN_KEY` | output of `openssl rand -base64 32`, generated on your own machine; a different value for each environment | Preview and Production | yes |
| `CALENDAR_FAKE` | delete it from Preview once the real client is set | never in Production | no |

`CALENDAR_TOKEN_KEY` seals each person's Google connection. Changing it later disconnects everyone's calendars.

Redeploy after changing variables (Vercel applies them only to new deployments). On Preview, `/api/health` lists any calendar variable that looks wrong; in Production, the startup log does.

## 6. Check it

1. On the preview, open your profile and tap **Connect Google Calendar**. Google shows the unverified-app screen: **Advanced**, then **Go to ... (unsafe)**, then allow free/busy access.
2. You land back on your profile with "Google Calendar is connected."
3. Disconnect, tick **Smarter read**, and connect again: Google asks for the second scope as well.
4. On a trip with a date window, the organizer's Dates tab shows your busy days.
5. After the merge, repeat step 1 on the production URL.
