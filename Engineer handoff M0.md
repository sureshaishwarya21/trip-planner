# Engineer handoff: milestone M0

Paste everything below the line into a new Claude Code session (or a Claude chat with code tools), with the PRD attached as docs/prd.md. Export the PRD from the doc as Markdown first.

---

You're the founding engineer on a group trip planner. I'm the PM and I'll review every plan and every pull request. The full product spec is attached as docs/prd.md. Read it before anything else, then read this message twice, because it overrides the PRD wherever they disagree.

## What we're building and why it matters for this milestone

The product helps a friend group plan a trip together: collect everyone's preferences, find dates that work across real calendars, recommend flights and lodging that are fair to the whole group, split costs, and send reminders. It has two entry points. A group can ask the app to help plan a new trip, or bring in a trip they've already planned and use the app for everything after that.

Your scope right now is M0 only: accounts, friend groups, invites, profiles, trips with both entry modes, and trip import. Nothing else. M0 has a hard deadline because a real 24-person cabin trip on Jan 29-31 will use the imported-trip path, and those friends need to be able to join, fill a profile, and see the trip by Dec 21. Calendar sync, the date solver, flights, Splitwise, payments, reminders, and itineraries are later milestones. If something in M0 seems to need one of them, stop and ask me rather than building it.

## Stack (decided, don't change without asking)

Next.js with the App Router and TypeScript, deployed on Vercel. Supabase for Postgres, auth, and row-level security. The Anthropic SDK for the one AI feature in M0 (trip import). Tailwind for styling. Vitest for unit tests and Playwright for end-to-end tests. Put the Claude model name in a single config constant so we can change it in one place, and use a current model suited to structured extraction.

The app is mobile first. Most friends will open an invite link on their phone from a group chat, so every screen has to work well at phone width before it works on desktop.

## Rules that hold for every line of code

1. Never store passport numbers, government ID numbers, loyalty account numbers, card numbers, or raw calendar event titles. The profile holds citizenship country and a free-text visa note the person writes themselves, and nothing more on that topic.
2. Every table gets row-level security. A user can read and write only rows for groups and trips they belong to. Write a test that proves a non-member can't read a group's data.
3. Money is stored in integer cents. There's no money logic in M0 beyond storing a trip's total lodging cost from import, but set the convention now.
4. Any external service (Anthropic now; Duffel, Google Calendar, and Splitwise later) is called only through an adapter in /lib/providers. Pages and API routes never call a vendor SDK directly.
5. Secrets live in .env.local and in Vercel's environment settings. Never ask me to paste a key into chat, and never commit one. Add .env.example with every variable name and a comment on where to get it.
6. Every feature ships with a Playwright test of its main flow and unit tests for any logic.

## M0 spec with acceptance criteria

### Accounts

Sign-in is by email magic link through Supabase auth. No passwords.

1. A new person can enter an email, click the link, and land signed in.
2. A person who arrived from an invite link lands back on that group after signing in, not on a generic home page.

### Friend groups and invites

A group persists across trips, so profiles are filled once per group, not once per trip.

1. A signed-in user can create a group with a name and becomes its organizer.
2. The organizer gets a shareable invite link. Anyone with the link who signs in joins the group as a member.
3. The organizer can regenerate the link, which makes the old one stop working.
4. The organizer can see a member list showing who has and hasn't finished their profile.

### Profiles

The target is under three minutes for a participant to finish, measured from the invite link. Fields save as the person goes, so closing the tab loses nothing.

Fields: display name, phone (optional), home airports (one or more, by IATA code with autocomplete from a static list), birthday (month and day, year optional), citizenship country, visa note (optional free text), ski or snowboard (none, ski, snowboard, both), activity interests (multi-select from a fixed list you propose), dietary needs (multi-select plus free text), budget comfort (low, medium, high), loyalty programs (program name and balance only), and cards held (product name only, from a list you propose).

1. Every field except display name is optional, and the profile counts as complete once display name, at least one home airport, and citizenship country are filled.
2. A member can edit their profile at any time and the change shows to the organizer on refresh.
3. A member can delete their account, which removes their profile and memberships.

### Trips and the two entry modes

A trip belongs to a group. When the organizer creates a trip, the first screen asks one question: plan a new trip, or bring in one that's already planned. Store this as entry_mode with the values new and imported.

1. A new trip is created with status draft, a name, and an optional rough idea in free text. It doesn't need to do anything else in M0.
2. An imported trip goes to the import flow below and is created with status dates_locked once the organizer confirms.
3. Every group member can see the trip page. Each member can mark themselves in, out, or maybe, and the trip page shows the counts.

### Trip import

The organizer pastes text into one box. That text might be an Airbnb or VRBO listing they copied, a booking confirmation email, a hotel confirmation, or plain notes like "Poconos, Jan 29 to 31, Otter Lodge, $4,200 total." We are not fetching URLs server side in M0, because rental sites block it; the organizer pastes the content itself.

The server sends the text through the Anthropic adapter and asks for structured JSON with these fields, each nullable: trip name, destination or address, start date, end date, lodging name, total lodging cost in cents, currency, number of bedrooms, number of beds, max guests, check-in time, check-out time, confirmation code, and a short notes field. The model should return null rather than guess when a field isn't in the text.

1. The organizer sees every extracted field in an editable form before anything is saved, with empty fields clearly marked as not found.
2. Nothing is written to the trip until the organizer clicks confirm.
3. If the extraction call fails or returns invalid JSON, the organizer gets the same form, empty, with a short message, and can fill it in by hand.
4. Write unit tests for the extraction adapter using at least three fixture inputs: a pasted Airbnb-style listing, a hotel confirmation email, and a one-line note. Mock the API in tests; don't call it.
5. The organizer can paste more text later to add a second booking to the same trip (for example, a car rental), which appends to the trip's bookings rather than overwriting the first.

### Data model for M0

Propose the schema in your plan, based on the data model table in the PRD, limited to what M0 needs: users, groups, group_members, profiles, loyalty_accounts, cards_held, trips, trip_members, and trip_bookings. Write it as Supabase migrations, not as dashboard clicks, so the schema lives in the repo.

## How we work together

Start by writing CLAUDE.md at the repo root with the product summary, the stack, the rules above, and the commands to run dev, tests, and type checks. Every future session reads that file first, so keep it current as the project changes.

Then work in this order, and stop for my review at each marked point.

1. Write docs/specs/m0.md restating this spec in your own words, with any questions you have listed at the end. Stop for my review.
2. Propose an implementation plan: the schema, the list of routes and pages, the order you'll build in, and how you'll test each piece. Flag anything in this spec you think is wrong or missing, with your reasoning. Stop for my review.
3. Scaffold the app, auth, CI checks, and the Vercel deployment first, before any feature code, and send me the preview URL.
4. Build one feature at a time in the order from your plan, each on its own branch with its own pull request. Run the tests until they pass before you tell me it's ready.
5. Before you ask me to merge anything touching auth, row-level security, or the import adapter, review your own diff for security problems and tell me what you checked.

When you report back, keep it short: what's done, the preview link, what you tested, anything you decided without me, and any open question. Don't paste large code blocks into chat; I'll read the pull request.

Ask me when a decision would be hard to undo, when the spec is ambiguous, or when you're choosing between options with a real tradeoff. Make the call yourself on naming, file layout, styling details, and library choices inside the stack, and mention what you picked in your report.

## Things I'll need to give you

You'll need a GitHub repo, a Vercel project, a Supabase project, and an Anthropic API key. Tell me exactly which of these you need and in what order once your plan is approved, and I'll set them up and put the keys in the environment myself.

## Done means

M0 is done when I can open the Vercel URL on my phone, create a group, send the invite link to a test account, have that account finish a profile in under three minutes, create an imported trip by pasting a booking confirmation, confirm the extracted fields, and see the test account mark themselves in. All tests pass in CI, row-level security is proven by a test, and CLAUDE.md and the README let a new session pick up the project without asking me anything.
