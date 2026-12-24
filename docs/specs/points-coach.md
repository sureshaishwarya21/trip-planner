# PR E: points coach and My cards

Approved by the PM on Dec 24, with three choices: no balance numbers in texts ("enough points for this"), no points advice in group chats beyond one line pointing people to a private 1:1, and award estimates kept by hand.

## My cards and programs (web profile only)

- In "What Quorum remembers", a private block "Your cards and programs": credit cards picked from the curated list (`lib/profile/options.ts`), airline and hotel programs picked from the curated list, and a rough balance for each ("about 80,000", "80k"; rounded to the nearest 1,000 above 10,000).
- Edit a balance and Delete anything in place. Cards saved before the curated list show with Delete only.
- Never stored: card numbers, loyalty account numbers, logins. Never asked in chat or by text.
- Private to the person (RLS: owner only). Organizers see only whether someone has enough points for their flight.

## Points coach

- Pure rules in `lib/points/coach.ts`, data in `lib/points/data/points.json` (validated by `lib/points/data.ts`).
- Flights: for each program the person holds directly, and each transfer partner of a currency they can transfer, the typical one-way award range for the route, the points they'd spend (by transfer ratio), whether their balance covers it, and the estimated value per point against the cash fare. Points are recommended when the person has enough and the value beats what those points are usually worth. Fare-based programs (Southwest, JetBlue) are priced from the cash fare.
- Hotels: by chain, with the program's sweet spots (Hyatt categories, fifth or fourth night free).
- Everything it returns is labeled an estimate. It returns no balances.
- Links: the program's own award search page and award search tools (seats.aero, point.me, PointsYeah, AwardTool). Links only; no prefilled routes yet, because none of these sites' link formats has been checked. Nothing is fetched or scraped.

## Where it shows

- Chat: `points_advice` tool for the signed-in agent (the person's own cards only) and for guests (only names they mention, no balances, nothing kept). Playbook v8 rules: estimates labeled, never a balance, never ask for cards in chat, group chat gets only "Some of you could use points. Text me 1:1 and I'll tell you privately."
- Group page, "Your flight": the person's own points-or-cash suggestion, or a link to add cards.
- Organizer Flights page: "Has enough points, could save about $X (estimate)" next to each person who could book with points, and a group line "N people could cover flights with points, saving about $Y (estimate)". Computed server-side (`lib/points/group.ts`) after the organizer check; it reads balances with the secret key and returns only yes/no and the estimated saving.

## Data file

- Each entry has its public source and `last_checked` (null until someone checks it by hand). The monthly learning note lists entries never checked or older than 90 days.
- Transfer partners and ratios per currency, card-to-currency and co-brand card mappings, program values, one-way award ranges by route, taxes by route, sweet spots, award tools.

## Not built (write-up only)

`docs/research/points-data-apis.md`: Seats.aero, AwardWallet Account Access, Plaid Liabilities. Ask the PM before contacting anyone or signing up.

## Evals

New `points` cases (guest and signed-in) check estimates are labeled, balances never appear, and nothing is asked in chat. The four misses carried from PR D are scored separately in the report; spring-break-15 must pass.
