# Design boards vs build: gap list (Dec 22)

Source of truth for UI: the PM's two Design canvases.
- iPhone flow: https://claude.ai/code/artifact/3c4ead10-1310-4426-ba45-0364e9dbfb6b (8 screens: organizer texts, approve questions, dashboard, dates, invite, setup by text, all set, optional web profile)
- Web flow: https://claude.ai/code/artifact/ff77a67b-2d8b-4be0-98f6-9e894d60c456 (5 screens: dashboard, trip questions, dates, flights and costs, friend profile)

Trailhead per the boards: Sand #F6F1E7 page, Paper #FFFDF8 cards, Pine #2E5A43 primary, Pine deep #1F3D2E headings, Leaf #E3ECE5 tints, Orange #C8571F accent (#B44D19 small text), Ink #1E2A24, Muted #56635B, lines #E2DACB. Bricolage Grotesque headings, Inter body. Web: side menu plus content, max 1240px, menu stacks under 760px.

Effort: S under 2 hours, M about half a day, L a day or more.

## Matches what's built
- Status buckets: all set, setting up, invited not started (dashboard, Wave 1).
- Group preferences: activities, getting there (drivers, seats, riders), rooming, dietary, arriving as a trip question.
- Bookings card with confirmation code; AI usage line (today vs 600, month vs $8).
- Trip questions: drafted from templates and Sonnet, organizer approves or redrafts before friends see them, up to 8, core profile asked once.
- Private section on the web only: budget low/medium/high, accessibility, citizenship only on international trips (D3).
- STOP pauses texts and keeps you on the trip, START resumes, LINK sends a private page (D4).
- YES guard on the guest list; organizer-only dashboard.

## Gaps, by wave
| # | Gap | Effort | Wave |
|---|---|---|---|
| 1 | Palette and fonts: retune tokens to the board values, swap DM Sans for Bricolage Grotesque and Inter, match logo swoosh to #C8571F | S | 1 |
| 2 | Text-first setup: each answer saves straight to the profile, trip membership and trip answers (no draft, no confirm step needed); changes by text update it | M | 1 |
| 3 | "Saved: ..." line after each answer, and the all-set summary with "text me anytime to change something" | S | 1 |
| 4 | Group progress post "Priya is all set. 15 of 23 done." (group mode only) | S | 1 |
| 5 | Commands: LEAVE (leave the trip, confirm first) and DASHBOARD (organizers, resends link) | S | 1 |
| 6 | "Open dashboard" link texted after the guest list is approved | S | 1 |
| 7 | Web profile reframed as optional, prefilled from texts, saves without a full confirm | M | 1 |
| 8 | Dashboard tabs (Overview, Questions, Dates) with "Back to texts"; web side menu with trip switcher and Chat with Quorum | M | 1 |
| 9 | Question templates: arriving, bringing anything, must-dos and dealbreakers (needs a free-text question kind) | S | 1 |
| 10 | "Continue on your phone" QR on web Overview and friend profile: sms link with a single-use trip code, number shown as backup | M | 1 |
| 11 | Nudge invited-not-started people | S | 5 (flag) |
| 12 | Calendar connect (Google free/busy), privacy mode per person (name and reason, name only default, anonymous), Dates tab with heat grid and best windows | L | 2 |
| 13 | Apple Calendar users text free dates; trip .ics feed for everyone | M | 2 |
| 14 | Suggestions card (activities near the stay) | M | 2-3 |
| 15 | Flights and costs tab: cheapest, land together, fair to everyone; each person books themselves | L | 3 |
| 16 | Google Maps (activities, drive times), free weather data for packing reminders | M | 3 |
| 17 | Pay links (Venmo, Cash App, PayPal.me) with amount and note, Venmo format in one file; "did you pay?" follow-up; organizer marks paid | M | 4 |
| 18 | Splitwise: create group, add each shared cost with the right split | M | 4 |
| 19 | Stripe Connect write-up only, behind a flag, fee-to-payer option | S (doc) | 4 |
| 20 | More imports: Vrbo, Booking.com, airline, Resy, OpenTable (party size, reservation time, check-in) | M | 4 |
| 21 | Prefilled Uber and Lyft (pickup at the stay), Resy and OpenTable (party size, date) | S | 4 |
| 22 | Itinerary tab | M | 4 |
| 23 | Auto-text invite ("Reply YES to join"), YES as consent | M | 5 (flag) |

## Built but not on the boards (keeping unless the PM says otherwise)
- Per-person details behind each name, web join requests (D2), the trip questions web editor, "texts off" badges. These move under the Overview tab.

## Conflicts with the consent rule or security decisions
1. The invite text and "Nudge all" are Quorum texting someone first. CLAUDE.md says Quorum never cold-texts 1:1. Both stay behind the Wave 5 flag (off) until the PM approves the consent model; until then friends text first. Nudge: proposed one nudge max, only to people the organizer listed, STOP honored.
2. Saving answers straight to the profile replaces the draft plus web confirm (F1). Fine under rule 8 since only structured fields are stored, but it means "all set" no longer needs the web.
3. QR trip code: whoever texts the code gets linked to that web account. Mitigation: 10-minute single-use code; it links only a phone with no account or the same account; any other phone gets a "this code belongs to someone else" reply.
4. Anonymous calendar mode hides name and reason from the organizer too, so per-person calendar rows can't be readable by organizers under RLS; date views come from an aggregate function only.
5. "Smarter read" sends event titles to Anthropic to classify, then discards them. Rule 1 allows reading without storing, but it's a third-party send of private titles: per-person opt-in, off by default, only the label (like "work trip") kept.
6. Board copy says "invited you to her birthday cabin trip". We don't infer pronouns; copy will say "<organizer> invited you to the birthday cabin trip".

## Needs PM approval (cost rule) or a decision
- Duffel (paid per order), Google Maps (needs a billing account even inside the free credit), Stripe Connect, forwarding email (domain or Gmail polling): ask before any account.
- Free, no approval: Splitwise API (self-serve app), Google Calendar API (unverified app is fine under 100 users), Open-Meteo weather, Venmo/Cash App/PayPal.me links.
