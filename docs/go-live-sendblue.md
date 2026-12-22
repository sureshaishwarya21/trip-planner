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

Texting invites and the nudge (the two approved consent texts) are Wave 5, which isn't built yet. Nothing in the app sends them, and there's no flag to flip. When the PM approves the consent model and Wave 5 ships, it will add one Production variable that stays off until set. This doc will name it then.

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
8. **Spend.** After the test, check the Anthropic console. A friend's whole setup should cost cents. The $10 limit stays on.

If any step fails, stop and send the step number and what you saw. Don't post the real intro yet.

## 5. Go live with the cabin trip

1. Text Quorum to start the cabin trip (or use the one already set up), confirm the list of 24, and copy the intro.
2. Post the intro in the cabin group chat.
3. Watch the dashboard. People who haven't started by Jan 15 can use the web fallback: they sign in at `https://quorumtrips.vercel.app/sign-in` with an emailed code.
