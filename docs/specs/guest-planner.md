# Guest mode and the expert planner

Approved by the PM on Dec 22, 2026. Built as five pull requests in order: A, A2, B, C, D. Each gets a Preview link and Playwright tests at phone and desktop sizes. Nothing merges without the PM's OK.

## Dates the app switches on by itself

Both are constants in `lib/config.ts`, compared against the current date, so nobody has to remember to flip them.

| Switch | Until Jan 31, 2027 | From Feb 1, 2027 |
|---|---|---|
| Guest mode in production | Off (Preview and local only) | On |
| App pause (all model spend this month) | $8 | $7 |
| Eval spend cap | Evals run only when the PM starts them by hand | $1 a month |
| Evals in CI | Manual only | Guest-path evals on every PR touching the prompt or agent; signed-in evals only with the `eval-full` label |

The pause message is the same at $8 or $7.

## 1. Try it now starts the real app (PR A)

- Remove the scripted preview and its "Preview" label. Keep the landing headline, the Try it now button and the sign-in link.
- Try it now opens `/try`: the real web chat, as a guest, with no account.
- A guest's draft lives in `guest_sessions` (trip name, dates or season, destination or candidates, group size, origins, budget range, vibe, must-dos, the friends' names, and the agent's last message), keyed by an httpOnly cookie. Abandoned sessions are purged after 24 hours by the daily job.
- Phone numbers and emails a guest types about other people are never stored on the server. They're held in an encrypted, httpOnly cookie in the guest's own browser, and the server shows only masked versions. They're saved only when the organizer signs in and confirms the list.
- Guest tools work on the draft only: start or update the trip, add names, weather, maps, destination and timing advice, flight links. No invites, links, texts, booking imports or calendar tools. Anything that would contact someone, save the trip or import a booking gets "Sign in to do this."
- Signing in (emailed code) turns the draft into a real trip through the existing core actions, as the signed-in organizer. The visible chat history carries over because it stays in the browser tab; the server carries the structured draft and the agent's last message only (CLAUDE.md rule 8).
- Nothing is sent to anyone from guest mode.
- The waitlist signup is replaced by sign-in. The waitlist table, its entries and its purge job stay.

## 2. Cost and abuse limits (PR A)

- Guests run on Haiku 5.5 at low effort. Signed-in chat keeps the current models.
- Guest budget: $2 a month inside the app pause. When it's used up, guests see "Sign in to keep planning. It's free." Signed-in users are unaffected.
- Per guest: at most 20 replies per session, and 3 sessions per IP per day, counted with the salted IP hash from the waitlist.
- The honeypot and minimum-time checks stay. Cloudflare Turnstile (free) is planned but only added if abuse shows up, after asking the PM.
- If Haiku scores poorly on evals, fix the prompt first; ask the PM before moving guests to Sonnet.

## 6. No monetization (PR A2)

- No paywall, trip pass, payments or access codes. The limits are cost protection only.
- Signed-in users only ever see a limit at the app pause: "Quorum's chat is taking a short break. Your trip, dashboard and links all still work." (The app name comes from `APP_NAME`.)
- Daily caps: keep only the per-person cap, raised to 200 replies a day. Remove the group cap.
- `agent_runs` gains `trip_id` and `organizer_id`. It stores tokens, model and cost only, never message text. Guest runs are tied to the trip and organizer when the guest signs in.
- `/admin`, open only to user IDs in `ADMIN_USER_IDS` (404 for everyone else): month spend against the pause, guest spend against $2, eval spend, and cost per trip and per organizer.
- One function, `limitsFor(organizer)`, returns each organizer's limits, and every limit check goes through it. Today it returns the same free limits for everyone; adding plans later means changing that function and adding a table.

## 3. The expert planner (PR B)

- `docs/agent/planner-playbook.md`, versioned: question frameworks by trip type (weekend, international, big group, couples), booking timelines, lodging tradeoffs by group size, tone, when to use tools instead of guessing, labeling estimates, and what never goes in a text (budget, visa, accessibility).
- One message can hold several facts. Pull them all out, confirm in plain words ("Paris, Jan 15 to 18, with Aayush"), skip what's answered, ask only for what's missing, one or two questions at a time.
- A code filter masks any phone number or email in a reply before it's sent, on top of the prompt rule.

## 7. Any trip question becomes a trip (PR B, knowledge base in PR D)

- Destination questions: 3 to 4 options, each with a one-line reason, a rough cost per person, the weather for those dates and group lodging fit. Then the one or two questions that matter most.
- Flight questions: airport choices, booking timing and typical fares labeled as estimates, plus prefilled Google Flights links for the route, dates and each person's home airport. The Duffel stub stays off until the PM approves it.
- Open-ended questions get expert answers, for example "where should I go with 15 people for spring break", "best flights to Lisbon from NYC", "cheap warm weekend in February", "what do we do in Kauai with a group". How the planner answers lives in the versioned playbook, `docs/agent/planner-playbook.md`, appended to the guest and signed-in prompts.
- Every question starts a draft trip: group size, dates or season, destination or candidates, origin cities, budget, vibe and must-dos go into structured trip fields (`trips.plan` for signed-in users, the session draft for guests), confirmed in one line ("Starting a draft: 15 people, spring break, deciding between Tulum, Miami and Puerto Rico."). Guests keep it in the session; signed-in users see it on their dashboard. Phone numbers and emails are never extracted from questions.

Booking honesty (PM, Dec 22, before merging PR B):

- Quorum can't book. When asked to book or find a place, it says so plainly, attaches prefilled Airbnb and Vrbo searches with the draft's destination, check-in, check-out and guest count (capped at 16, with a note to search twice for bigger groups), and offers to compare listings the group pastes in. Code adds a "can't book" line to any reply carrying those searches that doesn't already say it.
- Pasted Airbnb, Vrbo and Booking.com listing links are shown side by side (Option A, B, ...) and saved to the trip, where each member picks one on the group page ("Places to stay"). Only the site and listing id are stored, and the link is rebuilt from them, so tracking parameters are dropped. Nothing is fetched: no prices, availability, scraping or unofficial APIs. A guest's pasted places come along at sign-in.
- Once someone books, Quorum reminds them they can paste or forward the confirmation to save it.
- Guests: anything that would contact people gets the sign-in link and "Nothing is sent to anyone until you sign in." Code adds that line when a reply with the sign-in link leaves it out.

## Evals (PR B)

- At least 30 conversations: the PM's Paris message, typos, everything in one message, vague requests, a group of 24, and open-ended questions ("where should I go with 15 people for spring break", "best flights to Lisbon from NYC", "cheap warm weekend in February", "what do we do in Kauai with a group").
- Graded on: facts understood, nothing re-asked, a useful next question, no echoed phone number or email, budget rules kept. The first four of those checks that can be code are code; "useful next question" is graded by Haiku.
- CI uses a separate Anthropic key, `quorum-ci`, added by the PM as the GitHub secret `ANTHROPIC_API_KEY_CI`. Score reported in each PR.
- When evals run (PM, Dec 22): in January only when the PM starts them (the `eval-guest` or `eval-full` label, or "Run workflow"), with the app pause at $8. From Feb 1, by date: the guest set runs on its own on every PR touching the prompt or agent, the signed-in set only with the `eval-full` label, a $1 monthly eval cap, and the app pause at $7.
- The set and graders are in `evals/`, the workflow in `.github/workflows/evals.yml`. Each run's cost is kept in its artifact's name, so the monthly cap holds across runs.

## 8. Product metrics (PR D and /admin; tracking only, no payments)

Added by the PM on Dec 22.

- Funnel per trip: trip started (guest or signed in), guest signed in, friends invited, friends finished setup, dates locked, bookings added, trip completed.
- Activation: share of started trips that reach dates locked, and the median number of friends set up per trip.
- Retention: organizers who start a second trip, and how many days after their first.
- Cost: AI cost per friend set up, next to cost per trip and per organizer.
- Drop-off and value moments: where trips stall, abandoned guest chats, and the time from trip start to 5 friends set up and to dates locked.
- /admin: a monthly view of trips started, activation rate, second-trip rate and AI cost per trip by group size (under 6, 6 to 15, 16+), plus a simple funnel chart. Trips are real by default, including the PM's own (the 24-person cabin trip counts). A trip is internal, and left out of every metric, when the PM switches it to internal on /admin, or automatically when its name has the word "test" or the PM is its only member 7 days after it started; the PM's switch on /admin overrides either rule in both directions (PM, Dec 23). Migration 20261231020000 marks the "Paris January" and "Calendar test" trips internal and the cabin trip real, by name.
- Fake door, off by default: when on, organizers who lock dates on a trip with 6 or more people see "Unlock premium planning, $[X]." A click is counted and shows "It's free while Quorum is in early access," and nothing else changes. Build the flag, counter and copy slot; don't turn it on or show a price until the PM approves one.
- Privacy: metrics are counts and timings only, visible only to the PM. /privacy says we measure how trips progress, in anonymous totals. Trips from organizers who opt out count in cost totals only.

## 4. Getting smarter over time (PRs C and D)

- PR C, preference memory: rooming preference joins dietary needs, home airport and activities on the profile. The agent saves what people say and reuses it on their next trip. The profile shows each item with edit and delete.
  - Reuse and mention (PM, Dec 23): home airports, dietary needs, activities and rooming fill the new trip, and the chat says it once, added by code under the reply: "Using your usual: own room. Tell me if that's changed." Only preferences an earlier trip used are mentioned; the web confirm page shows them prefilled instead.
  - Rooming asks instead of reusing when it may not fit: "Room with my partner" (Quorum can't tell whether the partner is on this trip) or when no option of this trip's rooming question matches the saved label exactly (an organizer renamed them).
  - A correction updates the profile and the trip together. "What Quorum remembers" on the profile shows each item with "Last used on [trip]", edited in place, and Delete clears the value and forgets which trips used it.
  - Storage: `profiles.rooming`, and `preference_uses` (person, trip, preference name, when used, when mentioned), readable only by that person. Code: `lib/profile/preferences.ts`, `lib/core/preferences.ts`.
- PR D, learning signals: totals only, by trip type, with no group, person or trip IDs: suggestions accepted or dismissed, dates locked, questions skipped, chats abandoned. Used to rank suggestions and order questions.
- PR D, trip knowledge base: when a trip locks a destination and dates, record an anonymous outcome (trip type, group size band, origin regions, destination, season, rough cost per person, lodging type). After the trip, ask once, by text to people with a 1:1 thread or on the web, "Would you go again?" Patterns ground destination suggestions only when at least 3 similar trips exist; otherwise general knowledge, said plainly. No names, numbers, messages or anything that identifies a group.
- PR D, opt-out: "Don't use my trips to improve Quorum" on the profile excludes that organizer's trips from outcomes and signals.
- PR D also ships section 8, product metrics, in full (PM, Dec 23).
- PR D, monthly note in `docs/learned/`: top dismissed suggestions, most-skipped questions, proposed prompt changes, and anonymized real questions (personal details stripped) proposed for the eval set. No prompt change ships before the PM approves it.

## 5. Privacy page

- PR A: what a guest session keeps, the 24-hour purge, that guest messages go to Anthropic to write replies.
- PR D: anonymous learning totals and trip outcomes improve suggestions, and the opt-out toggle.
- Anthropic's Commercial Terms of Service, section B: "Anthropic may not train models on Customer Content from Services." (https://www.anthropic.com/legal/commercial-terms). The only stated exception is feedback a customer chooses to send (section A.3).

## Cost estimates

From the per-call costs in `docs/specs/agent-poc.md` and current list prices. The Jan 8 phone test gives real numbers.

- Guest chat on Haiku: about 0.1 to 0.2 cents per reply; about 1.5 cents for a typical 12-reply chat; about 4 cents for a 20-reply chat with many tool calls. $2 a month covers about 130 typical chats, and at least 50 if every chat hits the cap.
- Signed-in trip on Sonnet (about 50 cents for the organizer's setup, about 15 to 35 cents per friend for setup and later questions):

| Group size | AI cost per trip |
|---|---|
| 5 people | about $1 to $2 |
| 10 people | about $2 to $4 |
| 24 people | about $4 to $8.50 |

- Evals: about $0.15 to $0.20 per guest-path run, about $2 per signed-in run.

## Done checklist

- [ ] Try it now opens a real guest chat. The Paris message gets "Paris, Jan 15 to 18, with Aayush," no echoed number, and a smart next question.
- [ ] Signing in carries the guest trip into the account. Nothing is sent before sign-in.
- [ ] Guests who hit a limit see the sign-in message; signed-in users are unaffected until the $8 pause.
- [ ] Per-trip and per-organizer AI cost is logged and visible to the PM.
- [ ] Preference memory works across two test trips, and is editable on the profile.
- [ ] "Where should I go with 15 people for spring break" gives 3 to 4 grounded options and creates a draft trip with those fields.
- [ ] "Best flights to X" gives advice plus working prefilled flight links, with no paid API calls.
- [ ] "Book us an Airbnb" says it can't book and attaches Airbnb and Vrbo searches with the right dates and guests; pasted listings show side by side and the group can pick one.
- [ ] Outcome logging is anonymous, and the opt-out toggle works (tested).
- [ ] The eval set runs in CI with a score in the PR, and includes open-ended questions.
- [ ] The privacy page is updated.
- [ ] PR D, funnel: every step is logged per trip (trip started as guest or signed in, guest signed in, friends invited, friends finished setup, dates locked, bookings added, trip completed), as counts and timings only (tested).
- [ ] PR D, activation: share of started trips that reach dates locked, and the median number of friends set up per trip.
- [ ] PR D, retention: organizers who start a second trip, and the days between their first and second.
- [ ] PR D, cost: AI cost per friend set up, next to cost per trip and per organizer.
- [ ] PR D, drop-off and time to value: where trips stall, abandoned guest chats, and the time from trip start to 5 friends set up and to dates locked.
- [ ] PR D, /admin: a monthly view of trips started, activation rate, second-trip rate and AI cost per trip by group size (under 6, 6 to 15, 16+), plus a funnel chart, at phone and desktop sizes.
- [ ] PR D, exclusions: trips are real by default; only trips the PM switches to internal, trips named "test", and the PM's solo trips after 7 days are left out of every metric, with a switch per trip on /admin; trips from organizers who opt out count in cost totals only (tested).
- [ ] PR D, access: metrics are visible only to the PM (`ADMIN_USER_IDS`); everyone else is refused, and the metrics tables have RLS with no client access (tested).
- [ ] PR D, fake door: the flag exists and is off by default; when off, nothing changes (tested); when on, organizers who lock dates on a trip of 6 or more see the copy slot with no price until the PM approves one, a click is counted, and it shows "It's free while Quorum is in early access."
- [ ] PR D, eval: the guest eval runs once, only after the PM approves it, and scores the carried cases (ski group size, reunion lodging) separately.
- [ ] Lint, typecheck, unit, database and Playwright tests pass, with retries listed.
- [ ] Preview link sent for the PM to test on a phone.
