# Stripe Connect: write-up only

Status: proposal. No Stripe account exists and nothing is built. This needs a PM decision and a cost approval before any work starts.

## What it would add

Today no money moves through the app. People settle up with Venmo, Cash App or PayPal.me links that open their own app with the amount and note filled in, and the payer or the organizer marks it paid. Stripe Connect would let someone pay their share by card inside the app, with the money landing in the organizer's (or whoever paid's) bank account.

## How it would work

- **Account type.** Express connected accounts. Each person who gets paid (usually the organizer) goes through Stripe's hosted onboarding once: legal name, date of birth, last four of SSN (US), and a bank account. Stripe collects and holds all of it; the app stores only the connected account ID.
- **Charge type.** Destination charges: the payer pays on a Stripe Checkout page, and Stripe sends the money, less fees, to the payee's connected account. The app never sees card numbers (rule 1 in CLAUDE.md stays intact).
- **Platform.** The app would be the Connect platform, which makes it responsible for disputes and refunds on those charges, and for its own terms of service and privacy policy that mention payments.
- **Ledger.** A successful payment would write a `payments` row (the same table mark-paid uses) from Stripe's webhook, so balances, Splitwise sync and reminders keep working unchanged.

## Cost

| Item | Cost |
| --- | --- |
| Stripe account, Connect platform | No monthly fee for Express with Stripe handling pricing |
| Card payment | 2.9% + 30¢ per successful US card charge |
| Express connected account | $2 per monthly active account, plus 0.25% + 25¢ per payout |
| Disputes | $15 per dispute |

Worked example: one friend pays the organizer a $260 share by card. Card fee about $7.84, payout fee about $0.90, so roughly $8.74, and $2 for that month's active connected account. For the 24-person cabin trip with everyone paying one organizer, that's about $210 in card fees plus $2. Venmo and Cash App between friends are free from a bank balance, which is why they're the default.

Someone has to pay that fee: the payer (an added line at checkout), the payee (they receive less), or the platform. Stripe's prices are from their public pricing page as I know it; they should be checked on stripe.com/pricing and stripe.com/connect/pricing before approval, since I couldn't open those pages from this environment.

## What it would take

1. PM approval of the cost and who pays the fee.
2. A Stripe account in the PM's name (or the company's), with Connect turned on. Test mode is free and enough to build and test everything.
3. Terms of service and a privacy policy that cover payments, and a support contact for disputes.
4. Build, behind `lib/providers/payments/` like every other vendor: onboarding link, Checkout session, webhook (signature-checked) that writes `payments`, and a recording fake for tests. About three to four days including tests.
5. Stripe's review of the platform before live payouts, which can take a few days.

## Recommendation

Don't build it for the cabin trip. Pay links cover the need at no cost, and card payments add fees, platform liability and legal pages for a group of friends who already use Venmo. Revisit if groups ask to pay by card, or if the product starts collecting deposits for bookings it makes.

## Open questions for the PM

1. Is paying by card in the app wanted at all, or are pay links enough through M4?
2. If yes: who pays the card fee (payer, payee or platform)?
3. Whose name is the Stripe account in?
