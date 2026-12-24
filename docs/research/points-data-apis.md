# Points data APIs: Seats.aero, AwardWallet, Plaid Liabilities (plan only)

Written Dec 24 for PR E. Nothing here is built, nobody has been contacted, and nothing has been signed up for. Each of these costs money or needs a business agreement, so each needs the PM's approval under the cost rule before anyone reaches out.

None of these vendors' sites could be reached from the engineering session (its network allows only a short list of hosts), so the details below come from what was publicly known as of mid-2026 and are marked "to confirm" where they matter. Confirm each against the vendor's current pages before an approval request.

## Why we'd want them

PR E's coach works from a hand-kept data file and the rough balances people type on their profile. Its award prices are typical ranges, not what's bookable on a given day. Two things would make it much better: live award availability for the group's route and dates (Seats.aero), and real balances people connect themselves instead of typing (AwardWallet). Plaid would tell us which cards someone holds, which we already ask for on the profile.

## Seats.aero (live award availability)

- What it adds: cached award seat availability by route and date across the major programs (United, Aeroplan, Alaska, Flying Blue, Virgin Atlantic, Qantas and others), with the points price and taxes. The coach could say "Aeroplan shows saver seats SFO to LIH on Mar 12 for about 12,500 points" instead of a typical range, and the Flights page could show it next to each person's cash fare.
- Terms (to confirm): a personal API comes with the paid Pro plan and is for personal, non-commercial use with a daily call limit. Using it inside Quorum is commercial, so it needs a separate partner agreement. Their terms forbid scraping their site, which we won't do either way.
- Cost (to confirm): Pro is a monthly subscription; partner pricing is by agreement.
- How to request access: their site has a partner or API contact for commercial use. The request would describe Quorum, the expected volume (a few searches per trip, cached per trip like maps), and that results are shown only to the person or organizer, never resold.
- Fit with our rules: no personal data goes to them, only routes and dates. Calls would go through a new adapter in `lib/providers/awards/` with a fake for tests, and a per-trip cache and daily cap like `lib/maps/trip-area.ts`.

## AwardWallet Account Access API (real balances)

- What it adds: with the person's consent, their loyalty balances, elite status and expiration dates from the programs they've connected in AwardWallet. The coach would use real balances instead of "about 80,000", and could warn when points are about to expire.
- How it works (to confirm): the person has an AwardWallet account, and grants Quorum read access through AwardWallet's consent screen. AwardWallet holds their program logins; we never see them. We'd get balances back through the API.
- Terms (to confirm): business API, access by application and approval; pricing by agreement. Their terms limit use to showing people their own data.
- How to request access: their business or API page has an application form. The request would say what we read (balances and program names only), why, and how people revoke access.
- Fit with our rules: responses can include loyalty account numbers. We'd keep only program name and balance (rounded, as today), drop account numbers before anything is stored, and test that. The consent link would be on the web profile only. Revoking in AwardWallet or deleting on our profile removes the balances.

## Plaid Liabilities (card details)

- What it adds: for credit cards a person links through Plaid, the card's official name (for example "Chase Sapphire Preferred"), last statement balance, APR, minimum payment and due date. For Quorum only the card name matters: it would fill "Credit cards you have" without the person picking chips. It does not return rewards points balances, so it doesn't help the coach beyond what the profile already asks.
- Free Trial (to confirm): Plaid's Trial plan allows up to 10 live connections ("Items") at no charge, then needs a paid plan. Ten connections is enough for an internal test, not for the cabin trip.
- Security requirements (to confirm): production access needs Plaid's security questionnaire (encryption at rest and in transit, access controls, an incident process, a privacy policy that covers Plaid data). The access token Plaid returns is a long-lived secret that reads the person's bank data; holding it is the main risk.
- Fit with our no-card-numbers rule: Plaid never returns full card numbers, but it returns the last four digits ("mask") and account IDs. The safest design is a one-time read: link, read the card names, map them to our curated list, discard the mask, account IDs and balances, then call Plaid's item removal so we hold no access token at all. That keeps us inside rule 1 (no card numbers) and stores nothing beyond what the profile already stores.
- Recommendation: low value for the cost and risk, since people can tap their cards on the profile in seconds. Worth revisiting only if card picking turns out to be a drop-off point.

## Suggested order, if the PM wants any of these

1. Seats.aero partner request, since live availability is the biggest jump in advice quality and involves no personal data.
2. AwardWallet, once people use the coach enough that typed balances feel like friction.
3. Plaid, probably not.
