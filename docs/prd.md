# Group Trip Planner PRD

Dec 3, 2026 · Aishwarya

> Converted to Markdown from [docs/prd.pdf](prd.pdf) on 2026-12-04. The PDF is the source of record. For milestone M0, [docs/handoff-m0.md](handoff-m0.md) overrides this document wherever they disagree.

## Summary

We're building a group trip planner that does the coordination work one friend usually absorbs: collecting preferences, finding dates that actually work against real calendars, picking flights and lodging that are fair to the whole group, and getting everyone paid up. The working name is TBD.

The core insight is that group travel isn't a search problem, it's an optimization problem over people. The organizer's cheapest flight is rarely the option that minimizes total group cost and pain, and the date everyone says works in a poll is rarely the date their calendars agree on. The product models the trip as one decision across many constraints: calendars, home airports, budgets, preferences, visas, and points balances.

Phase 1 is a free tool for your friends, tested on the Jan 29-31 cabin trip and used end to end for the March Kauai trip. Phase 2 is designed in from day one through real auth, a clean data model, and vendors that allow commercial use, so the friends tool can become a company without a rewrite.

The recommendation that shapes everything else: don't hold money or issue tickets in phase 1. Recommend, deep-link, and track who owes what through Splitwise. In-app booking and payments come once the group behavior is proven, because they carry real regulatory and liability weight.

## Problem and users

Group trips break in the same five places. Preferences live in a group chat nobody can search. Availability polls ignore real calendars, so a "yes" in Doodle turns into a conflict three weeks later. The organizer picks flights and lodging optimized for their own origin and budget. One person fronts thousands of dollars and spends a month chasing repayment. Logistics like visas, ski gear, and dietary needs surface after the booking instead of before it.

| Persona | What they want | Where it hurts today |
|---|---|---|
| Organizer | Decisions made fast with real buy-in | Chasing 20+ people for answers, fronting the lodging deposit |
| Participant | Say yes or no quickly, see their personal cost | 40-message threads, finding out the plan after it's set |
| Constrained participant | Have visa needs, budget limits, or work blackouts respected | Constraints discovered after booking, quiet dropouts |
| Treasurer (often the organizer) | Get paid back without awkward follow-ups | Manual Splitwise entry, Venmo reminders |

The organizer is the buyer and the distribution channel. Every trip they create pulls in 5 to 25 participants, which is the viral loop if this becomes a company.

## Competitive landscape

The market is crowded with apps that help a group coordinate and empty of apps that solve the trip for the group. Polls, shared itineraries, and cost splitting are table stakes; calendar-aware date finding, per-origin flight optimization, and points are the white space.

![Competitive landscape quadrant](prd-assets/competitive-quadrant.png)

*Diagram: "Everyone coordinates the group; nobody solves for it." Placed by zone from public feature comparisons, Nov 2026, not to scale. X axis is group intelligence (shared lists and polls → solves calendars, origins, budgets); Y axis is transaction depth (plans only → pays, books). "Transacts, no group brain" (top left): SquadTrip, Mindtrip, Airbnb. "Coordination tools" (bottom left): Batch, Howbout, Wanderlog, Splitwise. "Group solvers" (bottom right): this product, phase 1. "The open quadrant" (top right): phase 2, pays and books.*

**Competitive landscape · 7 players, 1 open quadrant**

● has it · ◐ partial · ○ not found in public comparisons as of Nov 2026

| App | Group voting | Calendar-aware dates | Cost splitting | Collects payments | AI planning | Flights optimized per origin | Points |
|---|---|---|---|---|---|---|---|
| Batch | ● | ○ | ◐ logs, no money movement | ○ | ○ | ○ | ○ |
| Wanderlog | ○ | ○ | ● | ○ | ◐ paid plan | ○ | ○ |
| Howbout | ● | ● | ○ | ○ | ○ | ○ | ○ |
| Mindtrip | ○ | ○ | ○ | ○ | ● | ◐ books, not group-optimized | ○ |
| SquadTrip | ○ | ○ | ◐ | ● via Stripe | ○ | ○ | ○ |
| Airbnb | ◐ shared wish lists | ○ | ○ | ◐ lodging only | ○ | ○ | ○ |
| Splitwise | ○ | ○ | ● | ○ | ○ | ○ | ○ |
| This product | ● | ● | ● via Splitwise | ◐ phase 2 | ● | ● | ● |

The threats worth watching are Mindtrip, which has funding and booking inventory and could add a group solver, and Airbnb, which owns the lodging decision for most friend trips. The defensible position is the solver plus the friend-group profile that persists across trips, not any single feature in the table.

## Goals, non-goals, and success metrics

Phase 1 succeeds if two real trips run through the product and the organizer would refuse to go back to the group chat. Phase 2 succeeds if groups you don't know create trips without being asked.

| Metric | Phase 1 target (friends) | Phase 2 target (scale) |
|---|---|---|
| Invitees who finish a profile within 48 hours | 80% | 60% |
| Days from group creation to locked dates | Under 7 | Under 7 |
| Participant onboarding time | Under 3 minutes | Under 2 minutes |
| Participants who say their flight felt fair (post-trip survey) | 80% | 80% |
| Trips where all shares are settled within 14 days of the trip | 90% | 90% |
| Participants who later create their own trip | Not tracked | 10% or more (the viral loop) |

Non-goals for phase 1 are in-app ticketing, holding or pooling group funds, a native mobile app, seat selection, multi-currency settlement, and corporate travel. Each one is a phase 2 candidate, not a never.

## Pilot

The two trips you already have on the calendar test opposite halves of the product, which is why they make a better pilot than a fake trip.

The Jan 29-31 cabin trip already has dates and a likely property (Otter Lodge), so it enters through the "we have a trip planned" path and tests trip import plus the back half: inviting 24 people, collecting profiles (activities, dietary needs, who's driving, couples for rooming), splitting a lodging bill under the $200 per person cap with your $500 sponsorship applied, pushing shares to Splitwise, sending payment reminders, and voting on the brewery, winery, and snow tubing plan. Those features need to be live by Jan 18 so people can pay and vote before the weekend.

The March Kauai trip already has a destination, so it also enters through import and sends everyone without a flight down the recommendation branch. It tests flight search from each person's home airport, the fairness objective, points versus cash per person, and fare-drop alerts. Flights for March are usually booked in January or February, so the flight module needs to work by early February at the latest.

Neither pilot exercises the date solver or destination recommendations, since both trips already have dates and places. Recruit one friend group planning a trip from scratch in February or March to test the new-trip path before the scale decision.

After each trip, run a 5-question survey and a 30-minute retro with two or three friends. That feedback decides what phase 2 builds.

## Feature specs

Ten features, sequenced so each trip pilot gets exactly what it needs. Claude does the fuzzy work (reading calendar titles, parsing lodging listings, drafting itineraries); deterministic code does anything that must be correct (availability math, cost splits, money).

| # | Feature | What it does | Phase | Build approach |
|---|---|---|---|---|
| 0 | Friend groups and profiles | Persistent groups with invite links. Profile holds home airports, birthday, citizenship country and a self-declared visa flag, ski or snowboard, activity tags, dietary needs, budget band, loyalty programs and cards held. Each trip adds a short questionnaire. | 1 | Supabase auth with magic links, profile form that saves as you go, trip questionnaires as JSON schemas |
| 1 | Calendar sync | Reads free/busy from Google, Outlook, or an iCal URL. With opt-in, Claude reads event titles to infer soft blocks, like keeping the week before a product launch free for prep. | 1 | Google Calendar free/busy API, ICS parsing, Claude classifies titles into hard, soft, or ignore |
| 2 | Availability solver | Finds the windows the most people can make, separating hard conflicts from soft ones, and shows who's out for each option. | 1 | Deterministic scoring over a date grid, organizer sets quorum and trip length |
| 3 | Destination, flight, and lodging recs | Suggests destinations from group preferences and origins, then the flight set and lodging that best fit the group objective below. | 1 (lodging scoring), 2 (full) | Duffel flight search per origin, Duffel Stays for hotels, Claude parses pasted Airbnb and VRBO links |
| 4 | Points and rewards optimization | For each person, compares cash fare against award options and flags which card earns the most on the booking. | 2 | Manual balance entry, seats.aero for award availability, a static card earn-rate table |
| 5 | Payment | Computes each person's share and sends payment requests. In-app collection comes later. | 1 (requests), 2 (collection) | Venmo and PayPal request links, Stripe Connect in phase 2 |
| 6 | Reminders | Deadline-driven nudges: vote by, book your flight by, pay your share by, passport valid six months past return. | 1 | Scheduled job plus email (Resend) and SMS (Twilio) |
| 7 | Itinerary and activities | Drafts a day-by-day plan from preferences and budget, lets the group vote, exports to calendars. | 1 | Claude drafts, group votes, .ics export |
| 8 | Fare tracking | Re-prices watched routes daily and alerts on drops below a threshold. | 2 | Scheduled re-search, price history table, alert rule |
| 9 | Splitwise sync | Creates the trip group in Splitwise and pushes each expense with the right split. | 1 | Splitwise OAuth and create-expense API |

### The group flight objective

The recommendation engine picks one flight per person, but scores them as a set. For each candidate set it computes total cash cost, the spread in arrival times, and stops, then penalizes any single person paying far above their own cheapest option. The organizer can move the weights with sliders labeled in plain words (cheapest overall, land together, fair to everyone).

$$
\text{score} = w_c \sum_i \text{cost}_i + w_a \,(\max_i \text{arrive}_i - \min_i \text{arrive}_i) + w_s \sum_i \text{stops}_i + w_f \max_i (\text{cost}_i - \text{best}_i)
$$

The last term is the fairness penalty: how much worse off the most disadvantaged person is versus the best flight they could have booked alone. With 24 people the candidate space is large, so the solver searches each origin once, keeps the top 10 offers per person, and runs a greedy pass anchored on arrival windows rather than brute-forcing every combination.

### Fare tracking, honestly

The old advice about a magic booking weekday doesn't hold up well against dynamic pricing. The product should watch, alert, and show price history rather than claim to predict the best day. A prediction feature can come later once the price history table has a few months of data behind it.

## Core user flows

![Trip lifecycle diagram](prd-assets/trip-lifecycle.png)

*Diagram: "Two ways in, one shared path once the trip is set." Start a trip (organizer invites the group), then two branches. "Help us plan a new trip": Join and profile (prefs, airports, visa flag, budget) → Sync calendars (free/busy, Claude flags soft blocks) → Propose dates and vote (top 3 windows, the group locks one) → Recommend (destination, flights per origin, stays). "We have a trip planned": Import the plan (paste links or forward confirmations, Claude pulls dates, place, bookings) → Fill the gaps (who is in, profiles, rooming, and who still needs to book), with a dashed line to Recommend for "anyone still needing a flight". Both branches merge into: Book what is left (flights, lodging, activities) → Split costs (shares to Splitwise, pay request links) → Remind and plan (deadlines, Claude drafts the days) → Take the trip (then a retro that feeds the next build).*

**Trip lifecycle · 12 steps**

Every trip starts with one question to the organizer: plan a new trip, or bring in one that's already planned. The two paths merge once dates, place, and lodging are set, so everything after that point is built once. The dashed line is the hybrid case: a trip with a set destination where some people still need flights.

### Two entry modes

| | Help us plan a new trip | We have a trip planned |
|---|---|---|
| Organizer starts with | A group and a rough idea ("beach, March, under $1,500") | Dates, a place, and usually a lodging booking |
| First screen | Trip questionnaire and calendar connect | Import: paste listing and booking links or forward confirmation emails; Claude extracts dates, address, costs, and confirmation details for the organizer to confirm |
| What the app decides | Dates, destination, flights, lodging | Only what's missing: rooming, who still needs a flight, activities |
| Calendar sync | Required for the date solver (or manual availability) | Optional, used only to flag conflicts with the set dates |
| Participant ask | Fill the profile, vote on dates and options | Confirm you're in, fill the profile, book your own flight by a deadline |
| Pilot that uses it | The next trip started from scratch | Cabin trip (fully planned), Kauai (destination set, flights open) |

The imported path is the faster win and likely the more common one, because most groups decide the where and when in a group chat before anyone opens an app. It also makes a strong acquisition wedge: an organizer who already booked an Airbnb can bring the group in and get cost splitting, reminders, and itinerary voting in under five minutes. Trip import ships in M0 so the cabin trip can use it.

## Architecture and stack options

Option A is the recommendation because it's the only one that serves both phases without a rewrite, and it's the stack Claude Code writes most reliably. The other two are real choices with different tradeoffs.

| Option | Stack | Strengths | Weaknesses | Fit |
|---|---|---|---|---|
| A. Managed full stack | Next.js on Vercel, Supabase (Postgres, auth, row-level security, scheduled functions), Claude API, TypeScript throughout | Free tiers cover the friends phase, auth and database solved on day one, scales to a startup, one language | Some vendor coupling, Python-heavy optimization would need a separate worker | Friends first, then scale |
| B. Claude artifact app | A published Claude artifact with its shared database capability | Shippable in a weekend, zero hosting, friends open a link | No Google Calendar or Splitwise OAuth, no scheduled jobs for reminders or fare tracking, no path to a company | A throwaway prototype of the preference survey only |
| C. Custom backend | React frontend, FastAPI (Python) backend, Postgres on Render or Fly | Python for the solver and future fare-prediction models, full control | You own auth, migrations, deploys, and uptime, which is the opposite of sustainable for a side project | Only if the solver becomes the core IP |

Within option A, keep the solver and the flight objective as pure functions in a separate package. If they later need Python or more compute, they move to a worker without touching the rest of the app.

![Option A architecture diagram](prd-assets/architecture.png)

*Diagram: "One server, one database, every vendor behind an adapter." Mobile-first web app on Vercel (organizer and friends sign in with a magic link) → Next.js server and API routes (availability solver: pure function, unit tested; flight objective: scores flight sets for the group; provider adapters: one file per vendor) ↔ Supabase (Postgres with RLS; auth via magic links; scheduled jobs). The server makes vendor calls and Supabase runs reminders and fare checks against external providers: Duffel (flights and stays), seats.aero (award seats), Google Calendar (free/busy), Claude API (parsing, drafts), Splitwise (group expenses), Resend and Twilio (email and SMS).*

**Option A architecture · 3 layers, 6 providers**

The server owns the logic, the database owns state and scheduled work, and no page or job talks to a vendor except through its adapter.

## Data model

Groups persist across trips, so a friend group answers its profile questions once and every future trip inherits them. Sensitive data is minimized at the schema level rather than by policy.

| Entity | Key fields | Notes |
|---|---|---|
| users | id, name, email, phone, home_airports[], birthday | One row per person, shared across groups |
| groups / group_members | group id, name, invite code; member role (organizer, member) | The persistent friend group |
| profiles | user id, activities[], dietary[], budget_band, ski (bool), citizenship_country, needs_visa_note | No passport numbers, ever |
| loyalty_accounts | user id, program, balance, as_of | Balances only, no account numbers or logins |
| cards_held | user id, card product | Product name only, used for earn-rate suggestions |
| calendar_connections / busy_blocks | provider, encrypted token; start, end, kind (hard, soft) | Raw event titles are classified and discarded, not stored |
| trips / trip_members | group id, status, destination, dates; member RSVP, origin airport | entry_mode is new or imported. A new trip moves through draft, dates locked, booked, done; an imported trip starts at dates locked |
| date_options / votes | trip id, window, score, who's out; member vote | Solver output plus the group's vote |
| flight_offers | trip member, Duffel offer id, price, depart, arrive, stops, fetched_at | Kept for price history and fare tracking |
| lodging_options | trip id, source URL, price, beds, rooms, parsed notes | Airbnb and VRBO links parsed by Claude |
| itinerary_items / item_votes | trip id, day, title, cost, link | Drafted by Claude, voted by the group |
| expenses / shares | trip id, payer, amount, splitwise_id; member, owed, paid | The money ledger |
| reminders / fare_watches | trip id, rule, send_at, channel; route, threshold | Drive the scheduled jobs |

## Integrations and API reality check

The flight API landscape changed this year: Amadeus shut down its free self-service APIs on July 17, 2026, so the old default for side projects is gone ([PhocusWire](https://www.phocuswire.com/amadeus-shut-down-self-service-apis-portal-developers)). Duffel is now the clear self-serve choice, and it covers both search and booking ([Geekflare](https://geekflare.com/guides/flight-booking-api/)).

| Need | Provider | Access | What it means for us |
|---|---|---|---|
| Flight search and booking | Duffel | Instant self-serve signup, REST API with Node, Python, and Ruby clients | Primary flight source. Search in phase 1, booking possible in phase 2 |
| Flight search (fallback) | Google Flights data via third-party scrapers such as [this Apify actor](https://apify.com/kuezi/flight-offers-api) | Pay per search, a fraction of a cent each | Fine for price checks in the friends phase, a terms-of-service risk at scale |
| Flight search (enterprise) | Amadeus Enterprise, Skyscanner partner API | Sales-gated, approved partners only | Phase 2 options once there's traction |
| Hotels | Duffel Stays | Same Duffel account | Search, quote, and book hotels |
| Vacation rentals | Airbnb, VRBO | No public API | Users paste listing links, Claude extracts price, beds, and rooms |
| Calendars | Google Calendar, Microsoft Graph, iCal URLs | OAuth or a pasted URL | Read-only free/busy by default |
| Award availability | seats.aero | Pro tier is $9.99 a month for personal use at 1,000 calls a day; commercial use needs approval | Fine for friends, a gate before scaling |
| Group expenses | Splitwise | OAuth, create groups and expenses with paid and owed shares | Each user connects their own account |
| Payments | Venmo and PayPal request links now, Stripe Connect later | Links need no approval | See the payments section |
| Email and SMS | Resend, Twilio | Self-serve | Reminders and invites |
| Intelligence | Claude API | Self-serve | Calendar title classification, listing parsing, itineraries, destination ideas |

The Amadeus shutdown is the strategic lesson: any self-serve API can be pulled. Wrap every provider behind an adapter interface from day one so a provider swap is a one-file change.

## Payments and money movement

You asked for actual payment in the product, and it belongs on the roadmap, but holding other people's money is the single biggest source of legal and liability exposure here. The plan is to stage it so the product earns that complexity.

| Stage | How money moves | What we build | Risk |
|---|---|---|---|
| Phase 1 | Organizer pays lodging on their own card (and keeps the points). Each person books their own flight. | Share calculator, Splitwise push, Venmo and PayPal request links, payment-status tracking | Low. The app never touches funds |
| Phase 2a | Participants pay the organizer through the app; funds go straight to the organizer's account | Stripe Connect with the organizer as the connected account | Moderate. Stripe carries most of the compliance load |
| Phase 2b | App books flights or hotels on the group's behalf | Duffel booking with per-person card payment | Higher. Seller-of-travel registration rules apply in some states, including California, so get counsel before launch |
| Phase 3 | Pooled trip wallet or a virtual card per trip | Stripe Issuing or a banking partner | Highest. Money transmission questions, only with real scale |

The rewards angle works without touching payments: the app tells each person which card to use for their booking and nudges the organizer to put the lodging on the highest-earning card, which for your cabin trip is the Amex Platinum.

## Privacy, security, and trust

Friends will connect calendars and share travel documents only if the product asks for the minimum. Every rule below is enforced in the schema or the code, not left to good intentions.

- Calendars are read-only and default to free/busy. Event titles are read only with opt-in, classified by Claude into hard or soft blocks, and then discarded.
- Visa handling stores citizenship country and a free-text note the person writes themselves. No passport numbers, document scans, or immigration details.
- Loyalty data is program name and balance only. No account numbers or logins, which also keeps you clear of scraping loyalty sites.
- OAuth tokens for Google and Splitwise are encrypted at rest. Postgres row-level security limits every row to members of its group.
- Anyone can export or delete their data from their profile page, and leaving a group removes their busy blocks immediately.
- Google treats calendar access as a sensitive scope. An unverified app can be used by up to 100 test users, which covers the friends phase; verification is a phase 2 task with real lead time.

## Phased roadmap

![Phase 1 roadmap](prd-assets/roadmap.png)

*Diagram: "Pilot-ready for the cabin trip by Jan 18, flights by Feb 8." Phase 1, nights and weekends, one milestone at a time.*

| Milestone | Dates | Scope |
|---|---|---|
| M0 Foundation | Dec 6 to Dec 21 | Auth, groups, invites, profiles, trip import |
| M1 Coordinate | Dec 22 to Jan 4 | Calendar sync, date solver, reminders |
| M2 Money, plans | Jan 5 to Jan 18 | Splitwise, pay links, itinerary voting |
| M3 Flights | Jan 19 to Feb 8 | Duffel search, group objective, fare watch, points |
| M4 Learn | Feb 9 to Mar 31 | Lodging scoring, destination recs, two retros |

*Gates: cabin trip ready by Jan 18 (trip Jan 29), Kauai flights by Feb 8, scale decision by Mar 31. Phase 2, if the scale gate passes: Stripe Connect, in-app booking, Google app verification, a first revenue test.*

**Phase 1 roadmap · 5 milestones, 3 gates**

The two trips are the hard deadlines. M1 lands over the holidays, so if that slips, cut the calendar sync to iCal only and keep the Jan 18 gate fixed. The scale decision passes if at least three groups you didn't personally set up run a trip and two thirds of pilot participants say they'd use it again.

## How to build it with Claude Code

You act as product lead and reviewer, Claude Code writes and tests the code, and the repo itself holds the context so every session starts informed. Sustainability for your friends comes from three habits: tests that run on every change, previews on every pull request, and alerts that tell you when something breaks before a friend does.

### One-time setup (about two evenings)

1. Create accounts: GitHub, Vercel, Supabase, Duffel (test mode), Anthropic API, Resend, and a Google Cloud project for the Calendar API.
2. Install Claude Code, create an empty repo, and commit this PRD as docs/prd.md.
3. Ask Claude Code to scaffold the Next.js and Supabase app, wire auth with magic links, and set up linting, type checks, unit tests, and Playwright end-to-end tests before any feature code.
4. Connect Vercel to the repo so every pull request gets a preview URL your friends can click.
5. Add MCP servers for Supabase and GitHub so Claude Code can inspect the database and open pull requests, and Playwright so it can click through the app and check its own work.
6. Add hooks so type checks and tests run automatically after Claude edits files, which catches breakage while the change is still small.

### CLAUDE.md, the file every session reads first

```markdown
# Trip planner
Group trip planner. PRD: docs/prd.md. Specs: docs/specs/.

## Stack
Next.js (App Router), TypeScript, Supabase (Postgres + RLS), Vercel.
Providers live behind adapters in /lib/providers (duffel, splitwise,
calendar).

## Rules
- Never store passport numbers, loyalty account numbers, or raw calendar
titles.
- Every table gets row-level security scoped to group membership.
- Money math uses integer cents. Solver and scoring are pure functions with
tests.
- Every feature ships with a Playwright test of its main flow.

## Commands
npm run dev | npm test | npm run e2e | npm run typecheck
```

### The loop for every feature

1. Write a one-page spec in docs/specs/ with acceptance criteria (Claude can draft it from the PRD; you edit).
2. Start Claude Code in plan mode and ask for an implementation plan against the spec. Push back on the plan before any code exists, since that's the cheapest place to change course.
3. Approve, let it build on a branch, and have it run the tests until they pass.
4. Ask a review subagent to check the diff for security issues, especially anything touching OAuth, row-level security, or money.
5. Open the Vercel preview on your phone, click through the flow yourself, then merge.

For features that don't touch each other (Splitwise sync and reminders, say), run two Claude Code sessions in separate git worktrees in parallel. Keep the solver and anything money-related single-threaded and reviewed line by line.

### The first prompt

> Read docs/prd.md and CLAUDE.md. We're building milestone M0: auth, groups with invite links, and profiles. Write docs/specs/m0.md with acceptance criteria, then propose a plan. Don't write code until I approve the plan.

### Keeping it running for friends

Add Sentry for errors and uptime alerts to your phone, a Claude Code GitHub Action that reviews every pull request, nightly database backups (Supabase handles this on paid tiers), and a spend cap on the Anthropic and Duffel accounts. A short docs/runbook.md covering how to rotate keys, restore a backup, and add a test user means a broken weekend is a 20-minute fix instead of a lost trip.

## Cost model

The friends phase runs for roughly $15 to $50 a month on top of your Claude subscription. Only the seats.aero figure below was checked against a current source; the rest are approximate from memory and worth confirming when you sign up.

| Item | Friends phase (monthly) | Scale phase (monthly) | Note |
|---|---|---|---|
| Vercel | $0 (Hobby) | About $20 per seat (Pro) | Hobby is meant for non-commercial use, so move to Pro before charging anyone |
| Supabase | $0 (Free) | About $25 (Pro) | Free projects pause after inactivity, which matters between trips |
| Claude API | About $5 to $20 | Scales with trips | Use a smaller model for classification and parsing |
| Duffel | $0 to search in test and light use | Per-booking fees once booking ships | Check current pricing before phase 2 |
| seats.aero | $9.99 | Commercial terms by approval | [Source](https://supergood.ai/api-report-card/seats-aero) |
| Resend and Twilio | About $0 to $5 | Usage-based | SMS is the bigger line |
| Sentry and domain | About $1 | About $26 | Domain is roughly $12 a year |

The phase 2 revenue options worth testing are a per-trip fee paid by the organizer, booking commissions once in-app booking exists, and card or travel affiliate revenue. Each changes what the product optimizes for, so pick one deliberately rather than stacking all three.

## Risks, open questions, and decisions

| Risk | Likelihood | Mitigation |
|---|---|---|
| Friends don't finish profiles or connect calendars | High | Profile under 3 minutes, manual availability as a fallback, the organizer can see who's missing |
| A provider pulls self-serve access, as Amadeus did | Medium | Adapter per provider, a second flight source ready |
| No API for Airbnb or VRBO | Certain | Paste-a-link parsing, which is good enough for groups that shortlist 3 to 5 places |
| Scraped Google Flights data breaks or violates terms at scale | Medium | Use it only for price checks in the friends phase, Duffel as the source of record |
| Money and seller-of-travel liability | Low in phase 1 | No funds held until phase 2a, counsel before 2b |
| You run out of nights and weekends | Medium | One milestone at a time, pilots as hard deadlines |

The decisions below change what gets built first. Each one has a default so the build can start without waiting.

- Product name and domain (default: pick before M0 ends so invites look real)
- Calendar connection required or optional (default: optional, with manual availability)
- Who books flights in the Kauai pilot: each person, or the organizer on Duffel (default: each person)
- Web app or installable phone app (default: a mobile-first web app that installs to the home screen)
- Revenue model to test first in phase 2 (default: decide after the Kauai retro)
- Bring in a second builder or stay solo (default: solo through the pilots)

## Sources

- [Amadeus shuts down self-service APIs portal (PhocusWire)](https://www.phocuswire.com/amadeus-shut-down-self-service-apis-portal-developers)
- [Best flight booking APIs in 2026 (Geekflare)](https://geekflare.com/guides/flight-booking-api/)
- [Duffel API key concepts](https://duffel.com/docs/api/overview/key-concepts)
- [Duffel API surface, including Stays (API Evangelist)](https://github.com/api-evangelist/duffel)
- [Google Flights-backed flight offers API (Apify)](https://apify.com/kuezi/flight-offers-api)
- [seats.aero API tiers and limits (Supergood)](https://supergood.ai/api-report-card/seats-aero)
- [Splitwise Python SDK](https://pypi.org/project/splitwise/)

Other links embedded in the PDF (placement in the text not preserved by the conversion):

- https://highlights.ai/guides/social-travel-apps-collaborative-features
- https://tripriot.com/compare/group-trip-planner-apps/
- https://intercom.help/squadtrip/en/articles/8594426-what-is-squadtrip-and-who-is-it-for
- https://www.phocuswire.com/mindtrip-secures-12m-funding-launches-group-chat
- https://www.phocuswire.com/travel-planning-group-travel-expedia-airbnb-mindtrip-joyned
