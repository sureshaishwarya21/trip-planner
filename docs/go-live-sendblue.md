# Turning on texting (Jan 8)

The paid Sendblue line starts Jan 8. Until the four variables below are set in Vercel Production, the app sends no texts and runs no reminders. Production is `https://quorumtrips.vercel.app`.

## 1. Variables (Vercel > Project > Settings > Environment Variables > Production)

| Variable | Where it comes from | Notes |
|---|---|---|
| `MESSAGING_API_KEY_ID` | Sendblue dashboard > API keys, on the paid line | Not secret |
| `MESSAGING_API_SECRET` | Same page | Secret |
| `MESSAGING_FROM_NUMBER` | The paid line's number, written `+1` then 10 digits | Not secret |
| `MESSAGING_WEBHOOK_SECRET` | You make it: `openssl rand -hex 32` | Secret. The same value goes in Sendblue (step 2) |

Set all four together. With any one missing, texting stays off. Leave `MESSAGING_GROUP_MODE` unset (1:1 only, Quorum never posts in a group chat) unless you decide otherwise. Then redeploy: Deployments > the latest production deployment > Redeploy.

Check `https://quorumtrips.vercel.app/api/health`: `texting_line_set` should be `true` and `problems` should be `[]`.

## 2. Webhook (Sendblue dashboard, on the paid line)

- Receive webhook URL: `https://quorumtrips.vercel.app/api/channels/imessage`
- Signing secret: the same value as `MESSAGING_WEBHOOK_SECRET`. Sendblue sends it in the `sb-signing-secret` header, which is what the app checks. If the sandbox showed a different header name, set `MESSAGING_WEBHOOK_SECRET_HEADER` to that name.
- Point the free sandbox's webhook at the Preview URL, never at production.

## 3. Invites and the consent model

Today nobody gets a text they didn't start. Friends join by tapping the link in the intro the organizer posts in the group chat. That opens a text to Quorum, so the friend sends the first message.

For the cabin trip there are no invite texts (PM decision, Dec 22): everyone joins through the intro link. Texting invites and the nudge are Wave 5, built after the cabin trip behind an off-by-default Production variable, ready for the March Kauai trip. Nothing in the app sends them today.

### The intro you paste in the group chat

Quorum writes it for you when you approve the trip's list by text, and it arrives as its own message so you can copy it whole. It reads exactly like this, with your trip's name and its own link in place of the two placeholders:

> I'm using Quorum to organize {trip name}. Text it to set yourself up, about 2 minutes, all by text:
> https://quorumtrips.vercel.app/text/{code}
> Private details like your budget never go in texts; text LINK anytime for an optional private page. Text STOP to Quorum anytime to stop its texts.

- It's in your voice because you post it. Quorum never posts in the group chat while `MESSAGING_GROUP_MODE` is unset.
- The link is the tap-to-text link. It opens a page with one button that starts a text to Quorum's number with the join code filled in, so each friend sends the first message.
- The link only appears once the four texting variables are set. Before that, Quorum gives a web invite link (`/join/...`) instead, so copy the intro after step 1, not before.
- Copy it from Quorum rather than retyping it: the code is unique to your trip, and a friend whose number isn't on the list you approved is asked to have you add them.

## 4. Test from your phone before the group (about 30 minutes, with one or two friends)

Use a separate test group so the cabin trip stays clean, since each group has one active trip.

1. **Line works.** Text "hi" from your phone to the Quorum number. A reply should come within about 10 seconds. If nothing comes, check Vercel > Logs for `/api/channels/imessage`: a 401 means the secret or header in step 2 doesn't match.
2. **Opt-out.** Text STOP: one confirmation, then silence. Text START: texts are back on.
3. **Start a test trip.** Text something like "Plan a test weekend Feb 20 to 22 with Sam 415 555 0100" using a friend's real number. Answer its questions, reply YES to the list, and check:
   - The "Open dashboard" link arrives and opens your dashboard.
   - Your name shows on your row, not "No name yet". If you're asked for your name, answer it.
   - The intro text arrives for you to copy.
4. **Friend setup.** Post the intro in a small group chat with your test friends. Each friend taps the link, sends the text it opens, and answers the questions by text. Check:
   - Each answer is saved as given. Their row on your dashboard moves to Setting up, then Set up.
   - YES, MAYBE and NO set their RSVP. The dashboard RSVP line updates.
   - Asking about budget or passports by text gets pointed to the web page. Nothing private is saved from the chat.
5. **Links.** A friend texts LINK, gets a sign-in link, and opens it once. A second tap is refused. You text DASHBOARD and get your link again.
6. **Leaving.** One friend texts LEAVE, then YES. They come off the test trip, and the dashboard shows they left.
7. **Reminders.** The daily reminder job runs at 19:17 UTC. To run it now: Vercel > Settings > Cron Jobs > `/api/cron/reminders` > Run. Reminders go only to people who've texted Quorum, and only outside quiet hours (9am to 8pm their time).
8. **Spend.** Check it before you post the real intro (below).

### Checking Anthropic spend after the phone test

Open the Anthropic Console > Usage (or Cost), and look at today's total. Divide it by the number of people who set up, you included.

- **Normal for the test:** under $1 in total for you and two friends, or about 10 to 25 cents per person. Most of it is Sonnet replies, at about 1 to 2 cents per text Quorum sends back. Screening and booking imports add a cent or two.
- **Normal for 24 people:** about $3 to $6 for everyone's setup, spread over the days people join. Questions and RSVPs later in January add a few cents each.
- **Worth stopping for:** more than 50 cents for one person's setup, or a total that keeps rising while nobody is texting. Send me the numbers before posting the real intro.

The limits that protect the $10 cap:
- The app stops agent replies when the month's recorded spend reaches $8, which leaves room under the console's $10 limit. Each person gets at most 200 replies a day; there is no separate cap for the group.
- When the monthly limit is hit, friends get "Quorum is taking a break for the rest of the month. Your organizer knows. You can still use the web pages in the meantime." You get a heads-up too, and the web pages keep working.
- Spend resets on the 1st of each month (UTC), so onboarding (Jan 8 to 15) and the trip itself (Jan 29 to 31) share January's $10.

If any step fails, stop and send the step number and what you saw. Don't post the real intro yet.

## 5. Go live with the cabin trip

1. Text Quorum to start the cabin trip (or use the one already set up), confirm the list of 24, and copy the intro.
2. Post the intro in the cabin group chat.
3. Watch the dashboard. People who haven't started by Jan 15 can use the web fallback: they sign in at `https://quorumtrips.vercel.app/sign-in` with an emailed code.
