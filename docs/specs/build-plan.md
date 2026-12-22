# Build plan (PM direction, 2026-12-21)

This is the PM's full build direction, saved word for word. It replaces all earlier build instructions. Re-read it at the start of each wave and after any context compaction. Progress is tracked at the bottom of this file and in `docs/qa/backlog.md`.

The attached logo is saved as `docs/brand/quorum-logo-source.webp`.

---

PM direction: build the full product today, from the PRD, my hands-on feedback, the QA results, and the design and logo decisions below. This message replaces all earlier build instructions. Read it all before starting.

STEP 0: Save this entire message to docs/specs/build-plan.md (replacing the earlier version) and commit it before writing any code. Re-read that file at the start of each wave and whenever your context is compacted. Track progress there and in docs/qa/backlog.md, marking each item done as you finish it.

Thank you for fixing the critical consent bug (09acc06) right away. That was the right call.

RULES FOR TODAY
1. Build continuously through all six waves. Don't stop for my review between features. Stop only for: anything that costs money (approval request per the cost rule), anything irreversible, or a product decision with a real tradeoff.
2. Where a vendor account isn't set up yet, build behind the adapter against a recording fake, with tests, and tell me what to sign up for. Don't block on me.
3. Preview and staging only. No merge to main or production until I've tested and approved.
4. Every feature gets unit tests, a Playwright test of its main flow at phone and desktop sizes, and RLS tests for any new table, with explicit grants (staging blocks table access by default).
5. After each wave: push, confirm CI is green, self-review the diff for security, and send me a short report: what's done, what to test on the preview, decisions made without me, and setup items for me.

MY FEEDBACK FROM TESTING (every item must be addressed)
F1. Bug, launch blocker: answers I gave in the friend chat (airport, vegetarian, hiking, snorkeling, beaches, good food, who I'm paying for) did not appear on the confirm page. Prefilling the confirm page from chat is the core of the setup design.
F2. Setup asks too few questions. Airport, dietary, activities, and who I'm paying for isn't enough to plan a trip.
F3. Questions should adapt to the trip. Activity options must fit the destination and season (Kauai: snorkeling, hiking; Poconos in January: snow tubing, skiing, breweries), shown as checkboxes on the confirm page, and the agent should ask more specific follow-ups when an answer calls for it.
F4. Desktop: every page is phone-only. Each page needs a proper desktop layout, not a stretched phone view.
F5. Quorum should automatically text the people I invite, instead of me pasting an intro.
F6. The organizer has no place to see the group's preferences. The dashboard shows who's set up, not what people want.
F7. The organizer needs calendar linking, with AI that interprets calendars (a "product launch" means not free), an overlap view of availability and preferences, and dynamic suggestions based on the group's preferences.
F8. Regression check on today's fixes: the home page crash for new users (8be0077), the collapsed chat input (aacc2db), and the consent fix (09acc06) must stay fixed on phone and desktop.
F9. Setup friction that will repeat on production: sign-in emails linked to localhost until Site URL and redirect URLs were set; Supabase templates are locked until custom SMTP is connected (the checklist had these out of order); Vercel's framework preset wasn't Next.js on import; a malformed Supabase URL in Vercel wasn't flagged until /api/health.
F10. Brand: the Quorum logo (attached) must appear on the portal, recolored into the Trailhead palette, and the design system is built around Trailhead.

DECISIONS ON THE QA RESULTS
D1. Daily cap: raise it so 24 friends can onboard in one day during launch week. Add spend guards in the app: an $8 monthly ceiling on Anthropic spend (under the $10 account limit) and a per-person daily cap. When a cap is hit, the person gets a friendly "try again later" and the organizer is notified. Show today's usage and month-to-date spend on the organizer dashboard. No extra purchase needed.
D2. Forwarded intro web join: anyone not on the invite list who joins via the web goes into a "requested" state and sees nothing about the group until an organizer approves them. Invite-list members join directly as now.
D3. Citizenship is optional for domestic trips and only asked when the trip is international.
D4. STOP stops texts only. The person stays on the trip and can still use the web. Leaving the trip is a separate explicit action. Update the spec, tests, and the STOP confirmation text to say this.

DESIGN AND LOGO (decided; start the logo work alongside Wave 1)
1. Direction: Trailhead (pine green on sand with the orange accent, its layout, typography, warmth, and dark mode) across the whole app.
2. Logo: attached. Keep the exact shapes of my logo (the Q with the mountains, location pin, plane and swoosh, plus the "Quorum" wordmark). Recolor the navy parts to Trailhead's pine green and the periwinkle swoosh to Trailhead's orange accent. Also render a version with the swoosh in a lighter pine, and I'll pick between the two. Keep the cream background where the logo sits on light surfaces, and make a light-colored version for dark mode.
3. Produce the logo as SVG in public/brand/ so it stays sharp at every size, plus a simplified mark (the Q with the location pin) for the favicon, phone home-screen icon, and anything under about 40px tall.
4. Show the logo in the header of every page, on the sign-in page, and in the sign-in code email.
5. Add the recolored logo (both swoosh versions) to /design and send me screenshots at phone and desktop width, light and dark. Keep building while I look; if I haven't picked by Wave 6, use the orange swoosh.

WAVE 1: Jan 9 cabin-trip blockers (F1, F2, F3, F4, F6, F8, F9, D1 to D4, QA blockers)
1. Apply decisions D1 to D4.
2. Fix every "Blocks Jan 9" finding in docs/qa/summary.md, including:
   a. Organizer chat switching into friend setup right after the trip is created.
   b. Any signed-in user being able to block Quorum from replying to someone else's number.
   c. The expired-link page saying "Send /link to the bot" (it should say text LINK), LINK opening the home page instead of setup, and "Sign in with email" creating a second empty account (link it to the existing person instead).
   d. The dashboard missing invited friends who haven't texted yet; show them as "invited, not started" so I know whom to chase.
3. Fix F1 and add an end-to-end test that completes setup in chat and checks every field on the confirm page.
4. Two-layer questions (F2, F3):
   a. Core profile questions, asked once and reused across trips: home airports, dietary needs, who you pay for, pace (chill, balanced, packed).
   b. Trip questions, 4 to 8 per trip with checkbox options. When the organizer creates or imports a trip, Sonnet drafts them from destination, dates or season, and trip type, starting from templates: cabin or lodging (rooming: share a bed, share a room, couples together; driving: has a car, will drive, needs a ride; activities for the place; gear), flight trip (arrival and departure flexibility, flight preferences such as nonstop only, activities for the place), international (adds passport validity and citizenship). The organizer approves or edits the set before friends see it.
   c. In chat, the agent asks these conversationally and follows up when an answer needs detail. The confirm page shows the same questions as checkboxes, prefilled.
   d. Budget comfort, visa note, and accessibility needs are asked on the web page only, never in chat. Friend setup stays under 3 minutes.
   e. Core answers on the profile, trip answers on trip membership, with existing privacy tiers and RLS.
5. Group preferences panel on the organizer dashboard (F6): dietary counts, top activities ranked, home airports, pace split, rooming requests, drivers vs riders, and trip-question results. Individual details sit behind each name per the privacy tiers.
6. Desktop layouts for every page (F4).
7. F8 regression tests at phone and desktop sizes.
8. F9: fix the order and gaps in docs/setup-checklist.md for production, and add a check that flags malformed Supabase or other config values at startup and in /api/health.
9. Fix critical and high non-blocking QA findings; list the rest in docs/qa/backlog.md.

WAVE 2: planning intelligence (F7, PRD calendar sync, availability solver, recommendations)
1. Calendar connect through Google Calendar: free/busy by default; event titles read only with opt-in, classified by Haiku into hard busy, soft busy, or ignore (e.g. "product launch" makes the prior week soft busy), then discarded, never stored. Tokens encrypted at rest. Also support an iCal URL, and manual availability for anyone who won't connect.
2. Availability solver as a pure, tested function: given trip length, quorum, and candidate range, rank date windows by how many people can make it, separating hard from soft conflicts and showing who's out for each.
3. Organizer availability view: group overlap heatmap plus the top 3 windows, which the organizer sends to a vote; members vote in chat or on the web; the organizer locks dates.
4. AI suggestions from the group's preferences and overlap: destinations for new trips, activities, and date windows, each with a one-line reason tied to the group's answers. The organizer accepts or dismisses.
5. Tell me exactly what to set up in Google Cloud (project, OAuth consent screen in testing mode, client ID and secret, test users) and which Vercel variables they go in. Build against a fake until then.

WAVE 3: travel (PRD flights, lodging, points, fare tracking)
1. Flight search through Duffel behind its adapter (free test mode): each member's home airport to the destination for the locked dates; top 10 offers per person.
2. Group flight objective as a pure, tested function, per the PRD: score flight sets by total cost, arrival-time spread, stops, and a fairness penalty (the worst gap between someone's assigned flight and their own best option). Organizer sliders: cheapest overall, land together, fair to everyone. Each person sees their recommended flight with a deep link to book. No in-app booking.
3. Lodging: score pasted Airbnb, VRBO, or hotel listings (reuse import extraction) against group size, beds, rooming requests, and budget.
4. Points: members enter loyalty balances (program name and balance only) and cards held (product name only). Show per person whether points or cash looks better and which card to book with, from a static earn-rate table. No paid award-search API.
5. Fare watch: daily scheduled re-price of watched routes, price history, and an alert on a drop below the member's threshold, within Vercel Hobby cron limits.
6. Tell me what Duffel setup I need and which variables go where.

WAVE 4: money and logistics (PRD payments, Splitwise, reminders, itinerary)
1. Cost ledger: expenses in integer cents with currency, a payer, and splits that respect "who you're paying for" (e.g. someone covering a partner). Support organizer sponsorship (e.g. "I'm covering $500"). Each member sees what they owe and to whom.
2. Splitwise sync behind its adapter: each person connects their own account by OAuth; the organizer pushes the trip's expenses with correct shares. Tell me how to register the Splitwise app.
3. Payment request links: Venmo and PayPal, prefilled with amount and note. Track paid or unpaid; the payee can mark paid. No money moves through Quorum.
4. Scheduled reminders: vote by, book your flight by, pay your share by, passport valid 6 months past return (international only). iMessage only to people who've texted Quorum and haven't sent STOP; otherwise email. Organizer sets deadlines.
5. Itinerary: Sonnet drafts a day-by-day plan from activity preferences, pace, budget, and bookings; members vote on items; the organizer finalizes; export as .ics.

WAVE 5: outreach (F5)
1. Auto-text invitees: after the organizer confirms the list, Quorum sends each invitee one first message that names the organizer, explains the trip, includes the group's join code (per the consent rule from 09acc06), and offers STOP, then nothing more until they reply. Build behind an outbound-capable adapter against the fake, with a config flag that's off by default. Also build "Quorum creates the group chat" behind the same flag.
2. Send me an approval request for the cheapest provider that supports first messages and group creation (compare Linq, Sendblue Enterprise, and others), with exact cost and dates. Paste-the-intro stays the default until I approve.

WAVE 6: design and final QA
1. Apply Trailhead with the recolored logo across every page, light and dark, phone and desktop.
2. Rerun all four QA reviewers (PM, UX, security, UI) on the full product, including a fresh security data map covering every new table and vendor. Fix critical and high findings; list the rest in docs/qa/backlog.md.
3. Final report: everything built, what's live on the preview, how each item F1 to F10 and D1 to D4 was addressed, the remaining backlog, and a go/no-go recommendation for the Jan 9 cabin launch with a production cutover checklist.

Start with Step 0, then Wave 1 and the logo work.

---

## Progress

Status per item: `todo`, `doing`, `done` (with commit), or `blocked` (with reason).

| Item | Status | Notes |
|---|---|---|
| Step 0: save plan | done | this commit |
| Logo: SVGs, mark, /design screenshots | todo | |
| W1.1 D1 caps and spend guards | done | 60/person/day, 600/group/day; cap alerts to organizers |
| W1.1 D2 requested state for web joins | done | organizer approves on the dashboard |
| W1.1 D3 citizenship only for international | done |  |
| W1.1 D4 STOP stops texts only | done |  |
| W1.2a organizer chat mode | done |  |
| W1.2b agent_threads hijack | done | threads keyed by owner |
| W1.2c expired link, LINK to setup, no second account | done |  |
| W1.2d dashboard shows invited, not started | done |  |
| W1.2 other Jan 9 blockers from summary.md | done |  |
| W1.3 F1 chat answers prefill confirm page, e2e | done | text-first: answers save as given; e2e checks the web profile |
| W1.4 two-layer questions | done | plus free-text kind, arriving and must-dos templates |
| W1.5 group preferences panel | done |  |
| W1.6 desktop layouts | done | dashboard side menu and tabs; others reviewed at 1240px |
| W1.7 F8 regression tests | done | first-visit, chat-layout, invite-list consent e2e |
| W1.8 F9 checklist order, config check | done | lib/config-check.ts at startup and /api/health |
| W1.9 high non-blocking QA findings, backlog | done | docs/qa/backlog.md |
| W1 board gaps (palette, text-first, Saved lines, progress post, LEAVE/DASHBOARD, tabs, optional profile, QR) | done | |
| Wave 2 | done on branch, Dec 22 | Calendar connect (Google via fake until set up, iCal link, manual days, texted free or busy days), privacy modes (anonymous counts only as totals), smart read keeps only a label, availability solver, Dates tab heat grid and top 3, vote on web and by text, lock, AI suggestions with accept or dismiss, trip .ics feed. Google setup steps: docs/google-calendar-setup.md. |
| Wave 3 | done on branch, Dec 22 | Flights: per-person options (hand entry by the person or an organizer, or search), group objective with presets and sliders (cost, landing together, fairness), recommended set, share picks, each person sees only their own with a book link; flight search via a recording fake, Duffel adapter is a stub with no calls until approved. Maps behind MAPS_PROVIDER (Geoapify default, Google built but off, none falls back to Claude ideas), per-trip cache, daily cap 2,900, Open in Maps links, credits. Open-Meteo weather (forecast within 16 days, else last year on the same dates) with packing notes. Consent model for invites and Nudge: docs/specs/consent-model.md (awaiting approval). Not built: lodging scoring, points, fare watch (need Duffel or a later wave). |
| Wave 4 | done on branch, Dec 22 | Costs page: ledger in cents with splits, organizer adds costs for others, covering someone and sponsoring part of the trip, who-pays-whom, pay links for Venmo, Cash App and PayPal.me with amount and note (formats in lib/payments/links.ts), did-you-pay on the web and by text, mark paid by payer, payee or organizer. Splitwise: per-person OAuth, organizer pushes costs, sponsorships and payments, skipping anyone not connected (recording fake until registered). Imports by text and web chat for Airbnb, Vrbo, Booking.com, hotels, airlines, Resy and OpenTable, with read-back and YES (forwarding email on hold). Uber, Lyft, OpenTable and Resy links prefilled with the stay, day and party size (lib/links/outings.ts). Deadlines set by organizers, "Coming up" card, daily texted reminders through the channel adapter only to people who have texted, once per stage, 9am to 8pm local (profile time zone or area code); BOOKED, PAID and NOT YET replies. Itinerary: Claude drafts, everyone votes and suggests, organizer adds to the plan, final items in the .ics feed. Stripe Connect write-up only: docs/specs/stripe-connect.md. |
| Wave 5 | todo | After the cabin trip, for the March Kauai trip (PM, Dec 22) |
| Wave 6 | todo | |

## Addendum, Dec 22: design boards are the source of truth for UI

The PM sent two design boards (iPhone flow 3c4ead10-1310-4426-ba45-0364e9dbfb6b, web flow ff77a67b-2d8b-4be0-98f6-9e894d60c456) and these additions: friend setup is text-first (YES to the invite is consent, each answer saves to the profile as given, web profile optional for budget, accessibility and calendar); commands LINK, STOP, START, LEAVE, DASHBOARD; group post "Priya is all set. 15 of 23 done."; organizer gets an "Open dashboard" link after the guest list, dashboard tabs Overview, Questions, Dates and "Back to texts"; "Continue on your phone" QR with a single-use trip code; calendar privacy modes (name and reason, name only default, anonymous hidden from the organizer too), Apple users text free dates, .ics feed; pay links for Venmo, Cash App, PayPal.me with "did you pay?" follow-up and mark paid (Venmo format in one file); Splitwise API; Stripe Connect write-up only, ask before any account; bookings from Airbnb, Vrbo, Booking.com, airlines, Resy, OpenTable by paste or forward, no scraping or unofficial APIs; forwarding email needs approval; Uber, Lyft, Resy, OpenTable prefilled links; Google Maps and free weather; Duffel needs approval. Gap list and wave placement: docs/design/gap-list.md. Same rules: branch only, no merge without OK, nothing paid without "approved". Send a preview link and test results after each wave.

PM decision, Dec 22: approved the QR trip code safeguard (10-minute single-use code; it links only a phone with no account or the same account, any other phone is told the code belongs to someone else) and keeping the invite text and Nudge behind the Wave 5 flag, off by default.

PM decisions, Dec 22 (second message):
- QR safeguard approved as described. Invite text and Nudge stay behind the Wave 5 flag, off. Before Jan 8, write up the consent model for approval: invite only to people the organizer listed, one intro text saying who it's from and how to reply STOP, at most one nudge per person, STOP always wins. PM flips the flag once Sendblue is live.
- Approved: "the birthday cabin trip" with no pronoun; anonymous calendar mode built only from group totals; smarter calendar read per person, off by default, keeps only the label.
- Maps: provider adapter with MAPS_PROVIDER (geoapify, google, none). Default Geoapify free plan, no card; show the Geoapify and OpenStreetMap credit; stay under 3,000 requests a day; cache results per trip. Build the Google option too (switching = add key + change env var) but create no Google Cloud billing account. Use "Open in Maps" links for Apple and Google Maps, no embedded map. MAPS_PROVIDER=none falls back to Claude suggestions.
- Go ahead without asking: Splitwise, Google Calendar, Open-Meteo weather, pay links.
- On hold, ask when reached: Duffel, Stripe Connect, forwarding email address.
- Before Wave 2: confirm the staging migration ran, finish the e2e updates, send the preview link once CI is green. Nothing to main without approval.

PM decision, Dec 22 (invites): the cabin trip uses no invite texts; everyone joins through the intro link the organizer posts. Wave 5 (invite texts and Nudge) is built after the cabin trip, behind its off-by-default variable, using the agreed consent model (`docs/specs/consent-model.md`), ready for the Kauai trip in March.
