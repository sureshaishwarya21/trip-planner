# QA backlog

Status of every finding in `docs/qa/summary.md` (Dec 21) after Wave 1, plus items found since. Numbers match the summary. "Fixed" means the change is in and covered by a test; anything I couldn't confirm is listed as open.

## Fixed in Wave 1

| # | Finding | Where |
|---|---|---|
| 2 | Organizer switched into friend setup too early | 7005105, agent organizer mode |
| 3, 4 | Daily cap counted calls, nothing capped total spend | D1: per-call cost, $8 monthly ceiling, 60 per person and 600 per group per day |
| 5 | Anyone could block replies to a number | Threads keyed to their owner |
| 6 | Expired-link dead end, LINK went home, second account | 7005105 |
| 7 | Dashboard hid invitees who hadn't texted | "Invited, not started" card and count |
| 8 | Chat answers not matching option wording | Case-insensitive matching; text-first setup saves as given |
| 9 | Web chat didn't scroll to the newest reply | Scrolls to the end on each message; e2e |
| 12 | Forwarded "Set up on the web" link let anyone in | D2: web joins are a request the organizer approves; e2e |
| 14 | Dropped connection replaced the page | Chat send, trip profile save and profile autosave show an error and keep the input; e2e for chat |
| 15 | Chat link looked like the person's own bubble | Outlined card with an arrow |
| 16 | Intro talked about the organizer in the third person | Rewritten in the organizer's voice |
| 19 (part) | Citizenship required on a domestic trip | D3: only for international trips |
| 21 | STOP matched only exact forms | Wider opt-out keywords (D4) |
| 25 (part) | No way to leave a group | LEAVE by text, confirmed first. Data deletion is still open |
| 26 | Nothing said "you're all set" | Text-first all-set message and the group progress post |
| 27 | STOP from a friend made them vanish, wrong text for organizers | D4: STOP stops texts only; dashboard shows "texts off" |

## Open, before the cabin trip (Jan 9)

| # | Finding | Plan |
|---|---|---|
| 10 | Dark mode: focused text fields lose their border | Restyle with the Trailhead tokens in W1 follow-up |
| 13 | Placeholder email can be derived from a phone number | Random placeholder per account; block `.invalid` in the public sign-in form |
| 17 | Web-fallback friends land on the full profile and aren't asked who they're paying for | Send them to the optional trip profile instead of /profile |
| 19 (rest) | Dropdowns have no arrow; errors show at the bottom | Field-level errors and a select arrow |
| 20 | Several messages from a new number at once: only the first is handled | Serialize per number |
| 23 | YES check accepts "yes but remove Bob" | Accept only a bare yes; anything else re-reads the list |
| 29 | Tap targets under 44 px | Partly fixed in the new primitives; audit chips and Sign out |
| 31 | 14 px inputs zoom iPhone Safari | 16 px minimum on inputs |
| 35 | iMessages from an Apple ID email are dropped silently | Reply asking them to text from their phone number |

## Open, after the cabin trip

| # | Finding |
|---|---|
| 24 | Client-writable storage has no size limits or cleanup |
| 25 (rest) | Delete-my-data; manual runbook until built |
| 28 | Link page says "Welcome back" to a first-time friend |
| 30 | Contrast of hints and borders below AA in places |
| 32 | Dark mode not declared to the browser |
| 33 | Web chat has no live region for screen readers |
| 34 | Sign-in email comes from a plain Gmail address |
| 36 | Chat-created trip stays undated after a booking import |
| 37 | Invite link opened in another browser loses its destination |
| 38 | Theme styles copied across files (being replaced by Trailhead primitives) |
| 39 | Security hardening: cookie flags, security headers, contact-card host allowlist |
| 40 | Polish: blank home flash, default 404 and error pages, duplicate group names |

## Found since the QA pass

- The dashboard can't show open car seats (the board's "18 open seats"): driving answers don't carry a seat count yet. Add a follow-up question when someone says they're driving.
- `app/favicon.ico` still has the old colors; the SVG icon and PNGs are recolored. Regenerate it with the next icon change.
- Old `profile_drafts` rows are no longer written (text-first). Drop the table once the cabin trip is over.
