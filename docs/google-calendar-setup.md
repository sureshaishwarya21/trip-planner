# Google Calendar setup

Everything here is free. Don't create a billing account: the Calendar API and an OAuth consent screen in testing mode need none. Until this is done, previews use the built-in fake calendar (`CALENDAR_FAKE=1`), and people can still add an iCal link or mark busy days by hand.

## 1. Project

1. Go to console.cloud.google.com and sign in with the Gmail account that sends Quorum's codes (or any account you control).
2. Top bar, project picker, **New project**. Name it `quorum-calendar`. No organization. Create.
3. If Google asks for billing at any point, stop and tell the engineer; it shouldn't.

## 2. Turn on the Calendar API

1. **APIs & Services > Library**, search "Google Calendar API", open it, **Enable**.

## 3. OAuth consent screen (testing mode)

1. **APIs & Services > OAuth consent screen** (newer consoles call it **Google Auth Platform > Branding / Audience / Data access**).
2. User type **External**. App name: the product name from `lib/config.ts`. Support email and developer contact: your Gmail.
3. App domain fields can stay empty for testing.
4. **Data access / Scopes**, add exactly these two:
   - `https://www.googleapis.com/auth/calendar.freebusy` (busy or free only; the default)
   - `https://www.googleapis.com/auth/calendar.events.readonly` (only for people who turn on the smarter read)
5. **Audience**: leave publishing status as **Testing**. Under **Test users**, add the Google account of everyone who'll connect a calendar (up to 100). People not on this list get "access blocked".
6. Testing mode means each person's connection expires after 7 days and they reconnect. That's fine for the cabin trip; publishing (Google verification) is a later decision.

## 4. Client ID and secret

1. **APIs & Services > Credentials > Create credentials > OAuth client ID**.
2. Application type **Web application**. Name `quorum-web`.
3. **Authorized redirect URIs**, add each:
   - `https://trip-planner-git-claude-loving-darwin-0qgch0-quorum22.vercel.app/api/calendar/google/callback` (the branch preview)
   - Your production URL plus `/api/calendar/google/callback`, once there is one
   - `http://127.0.0.1:3000/api/calendar/google/callback` (local)
4. Create. Copy the **Client ID** and **Client secret** straight into Vercel (next step). Don't paste them anywhere else.

## 5. Vercel environment variables

In Vercel, Project > Settings > Environment Variables, for **Preview** (and Production when it's time):

| Variable | Value | Secret |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | the client ID, ends in `.apps.googleusercontent.com` | no |
| `GOOGLE_CLIENT_SECRET` | the client secret | yes |
| `CALENDAR_TOKEN_KEY` | output of `openssl rand -base64 32`, generated on your own machine | yes |
| `CALENDAR_FAKE` | `1` on Preview until Google is set up; delete it after | no |

`CALENDAR_TOKEN_KEY` is needed even with the fake, since calendar links are encrypted with it. Changing it later disconnects everyone's calendars.

Redeploy the preview, then open `/api/health`: it lists any calendar variable that looks wrong.

## 6. Check it

1. On the preview, open your profile, **Connect Google Calendar**. Google shows the testing-mode warning; continue.
2. You land back on your profile with "Google Calendar is connected."
3. On a trip with a date window, the organizer's Dates tab shows your busy days.
