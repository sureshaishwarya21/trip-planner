# QA summary, 2026-12-21

Four independent reviewers (PM, UX, security, UI) walked every flow in scope on a local copy of the preview build (production build, local Supabase with the same migrations, scripted model, fake iMessage provider), plus signed-out checks on the preview itself. Their full reports are in this folder: [pm.md](pm.md), [ux.md](ux.md), [security.md](security.md), [ui.md](ui.md).

- One critical security finding (C1) was flagged to the PM and fixed the same day (commit `09acc06`). Nothing else has been changed.
- 15 open findings block the Jan 9 cabin launch, and one more (#13) blocks it if staging allows password signup. Three of the blockers need a PM decision first.
- Row-level security held across every table and role, link tokens behaved, STOP blocked every send path, and no secrets were found in the preview's pages, scripts or logs.
- The real model, real Sendblue, group mode and a real iPhone were not testable here (see "Not tested").

Findings reported by more than one reviewer are merged into one row. "Blocks Jan 9" means a friend can't finish setup, the organizer can't run onboarding, or personal data is exposed.

## Findings by severity

| # | Severity | Finding | From | Blocks Jan 9 | Status |
|---|---|---|---|---|---|
| 1 | critical | Any account could put any phone number on its own invite list; the next time that person texted, they joined silently and the organizer could read their citizenship, visa note, budget and phone. | Security C1 | yes | **Fixed** (`09acc06`): joining needs the group's code in the person's own text plus a place on that group's list, and the private fields are shared per group only after the person confirms setup there. |
| 2 | high | The organizer is switched into friend setup as soon as the trip exists, so adding people, the YES read-back and the intro don't run as designed. The organizer is also never asked their own name, so the intro says "Your organizer" and they show as "Someone". | PM, UX 1 | yes | Open. Needs a check with the real model after the fix. |
| 3 | high | The daily cap (200 model calls per group) counts every call, not every message. 24 friends need about 200 to 250, so on launch day the group can hit "I've hit my limit" for 24 hours, with no link to the web fallback. | PM, UX 5 | yes | Open. **PM decision** (spend). |
| 4 | high | Nothing caps total Anthropic spend: the cap is per group, groups are free to create, and booking imports on Opus aren't counted. One person could use up the $10 limit during onboarding. | Security H3 | yes | Open. |
| 5 | high | Any signed-in user can permanently block Quorum from replying to someone's number by writing a conversation-state row keyed to it. | Security H1 | yes | Open. |
| 6 | high | Expired-link dead end: the page says "Send /link to the bot" (only plain LINK works), LINK opens the home page instead of setup, and "Sign in with email" creates a second, empty account that isn't in the group. Links last 30 minutes, so this will be common. | PM, UX 2 and 3, UI 17, Security L9 | yes | Open. |
| 7 | high | The organizer dashboard lists only people who joined. Invitees who haven't texted are invisible, and joiners without a name show as "Someone", so the organizer can't see whom to chase. | PM, UX 12, UI | yes | Open. |
| 8 | high | Chat answers that don't match an option's exact wording ("hiking" vs "Hiking") show as unselected on the confirm page, but Confirm still saves them where the person can't see or remove them. | PM | yes | Open. |
| 9 | high | The web chat never scrolls to the newest reply; on a phone the answer and the input end up below the screen. | UI 2, UX 18 | yes | Open. |
| 10 | high | In dark mode a focused text field loses its border (sign-in, setup, profile, import). | UI 1, UX 29 | yes | Open. |
| 11 | high | A friend whose number isn't on the list gets the organizer conversation and may start a stray trip. | PM, UX 4 | yes | **Partly fixed by #1**: if they tap the intro link, they now get "This number isn't on that trip's list yet. Ask your organizer to add it." Texting without the link still gets the organizer flow. |
| 12 | high | The forwarded intro's "Set up on the web instead" button lets anyone with the link join on the web and see all 24 people's names, birthdays, diets, airports, RSVPs and the cabin's address and cost. The invite never expires. | Security H2, PM, UX 15 | yes | Open. **PM decision**: approve web joins, drop the web button from the intro, or rotate the invite on Jan 15. |
| 13 | high | The placeholder email can be worked out from the phone number. Signing up with it first locks that number out of Quorum, and the public sign-in API will email `.invalid` addresses through the Gmail account. | Security H4 | if staging allows password signup | Open. Needs a check of the staging auth settings. |
| 14 | high | A dropped connection during chat send, setup Confirm or profile autosave replaces the page with "This page couldn't load", losing the chat and unsaved edits. | UX 6 | no | Open. |
| 15 | high | The setup link in chat is a full-width button in the same color as the person's own bubbles, so it reads as something they sent. | UI 3 | no | Open. |
| 16 | medium | The group intro talks about the organizer in the third person and falls back to "Your organizer asked…" when the name isn't known (always, by text). | UX 8, PM | yes | Open. Tied to #2. |
| 17 | medium | Web-fallback friends land on the full profile (32 credit cards, loyalty programs) and are never asked who they're paying for. | PM, UX 13 | yes | Open. |
| 18 | medium | On the preview, `/text/<token>` shows only the web button because `MESSAGING_FROM_NUMBER` isn't set. Any token shows the page without checking it. | UX 15 | yes | Config before launch (set once the Sendblue line exists). |
| 19 | medium | Confirm page friction: citizenship is required for a domestic cabin trip, dropdowns have no arrow so they look like text boxes, and the error shows at the bottom, not at the field. | PM, UI 9 and 10, UX 24 | yes | Open. Making citizenship optional for domestic trips is a **PM decision**. |
| 20 | medium | When a new number sends several messages at once (a contact card plus a text), only the first is handled. | Security M1 | no | Open. |
| 21 | medium | STOP only matches a few exact forms; "STOP please", "cancel", "quit" and "opt out" go to the model and get a normal reply. | Security M2 | no | Open. |
| 22 | medium | START used to rejoin the person to the trip silently on their next text. | Security M3, PM, UX 10 | no | **Fixed by #1** (a list entry alone no longer joins anyone). The START reply wording is still open. |
| 23 | medium | The YES check accepts "yes but remove Bob" and "yeah no", and confirms rows added in the same message. | Security M4, PM | no | Open. |
| 24 | medium | Client-writable storage has no size limits and nothing cleans up expired drafts and imports (free tier is 500 MB). | Security M5 | no | Open. |
| 25 | medium | No way to delete your data or leave a group (planned, not built). | Security M6, PM | no | Open. Suggest a manual runbook before launch. |
| 26 | medium | After Confirm nothing says "you're all set", nobody is asked "are you in?", and the organizer isn't told. | UX 7, PM | no | Open. |
| 27 | medium | STOP from the only organizer says "you've been taken off the trip", which isn't true. STOP from a friend makes them vanish from the dashboard without notice. | UX 9 and 11, PM | no | Open. |
| 28 | medium | The link page says "Welcome back" and "Continue as you" to a first-time friend. | UX 14 | no | Open. |
| 29 | medium | Tap targets under 44 px: chips 34, RSVP buttons 38, Sign out 20. | UX 17, UI 5 | no | Open. |
| 30 | medium | Contrast: gray hints in dark mode (4.1:1) and input borders in both modes are below AA. | UI 6 and 7, UX 28 | no | Open. |
| 31 | medium | 14 px inputs (invite copy field, paste box) make iPhone Safari zoom in. | UI 4 | no | Open. |
| 32 | medium | Dark mode isn't declared to the browser, so Safari's toolbar and native pickers stay light. | UI 8 | no | Open. |
| 33 | medium | The web chat has no live region, so screen readers don't announce replies or who said what. | UX 16 | no | Open. |
| 34 | medium | The sign-in email doesn't name the app and comes from a plain Gmail address, so it can look like spam. | UX 19 | no | Open. |
| 35 | medium | iMessages sent from an Apple ID email are dropped with no reply. | PM | no | Open. |
| 36 | medium | A trip created by chat stays undated if the organizer didn't give dates; a later booking import never sets them. | PM | no | Open. |
| 37 | medium | An invite link opened in a different browser loses its destination and lands on the home page. | PM | no | Open. |
| 38 | medium | Theme styles are copied across files (48 dark-mode pairs, the same chip style in 4 places), so a restyle has to touch every page. | UI 20 | no | Open. Addressed by the design direction. |
| 39 | low | Security hardening: session cookie readable by scripts and kept 400 days, `/api/health` public on the preview, no security headers, the contact-card fetch has no host allowlist, the stale-message check skips future or missing dates, trip names unescaped in the agent context, sessions pile up per iMessage turn, tokens in third-party logs. | Security L1 to L8 | no | Open. |
| 40 | low | Polish: blank home page for half a second after sign-in, default 404 and error pages, no "Saved" after confirm, setup page still says "nothing is saved" after confirming, duplicate group and trip headings, "Hi!" with an exclamation mark, `ski` missing from the setup checklist, long welcome profile, no hover or pending states, uneven type scale and spacing, muddy dark-mode banners, desktop is a narrow phone column. | PM, UX 10 and 20 to 30, UI 11 to 19 | no | Open. |

## Decisions for the PM

1. Daily cap (#3): raise the per-group cap for launch week, or count messages instead of model calls, and pair it with a global cap below the $10 limit (#4).
2. Forwarded intro and web joins (#12): approve web joins, remove the web button from the iMessage intro, or rotate the invite after Jan 15.
3. Citizenship on the confirm page (#19): optional for domestic trips, or keep it required.
4. STOP behavior (#27): keep removing friends from the trip on STOP, or only stop messages and show "Opted out" on the dashboard.

## Not tested

- The real model: the organizer and friend conversations as the model actually writes them, the 14 replies listed in ux.md, and the 11 prompt-injection messages listed in security.md. These need someone signed in on the preview.
- Real Sendblue and iMessage: link rendering, contact cards, the webhook secret header, group mode.
- A real iPhone in Safari (zoom, keyboard over the chat box, native pickers) and VoiceOver.
- Signing in on the preview (codes go to a real inbox), and staging's auth settings for #13.

## Fixed during this pass

- C1 (#1), with the side effect of closing #22 and part of #11. Recorded in `docs/specs/agent-poc.md` section 16.4c. Regression tests in `tests/db/imessage.test.ts` and `tests/db/rls.test.ts`. All 82 unit, 80 database and 36 end-to-end tests pass.
