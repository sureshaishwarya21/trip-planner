# QA report: PM review (Reviewer 1, role "pm")

Branch `claude/loving-darwin-0qgch0`, reviewed 2026-12-21 against `docs/specs/agent-poc.md` (sections 7, 8, 10, 16 to 16.4c) and `docs/prd.md`. Tested on the local mirror (http://127.0.0.1:3100, scripted mock agent, fake Sendblue) at iPhone 14 width first, then 1280x800. Used the preview only for signed-out checks.

Summary:
- Most of the web plumbing works end to end: email code sign-in, joining, the friend confirm page, the profile page, booking import (paste, review, confirm, append, outside-dates warning), the dashboard, STOP/START, the webhook secret check, duplicate and stale message handling. No page scrolls sideways at phone width. `npm test` (82) and `npm run test:db` (76) pass.
- Three defects would hurt the Jan 9 launch. (1) As soon as the organizer creates the trip, the agent switches them into the *friend* setup mode, so the step to add invitees and get the intro runs under the wrong instructions. (2) The 200-per-day cap counts every model call for the group, and 24 friends setting up on the same day will hit it. (3) Activities and dietary answers from the chat are saved, but they don't show as selected on the confirm page.
- The organizer can't see who hasn't started. The dashboard lists only people who already joined, and anyone without a name shows as "Someone", which includes an organizer who set up by text. A friend who hasn't RSVP'd stays "No answer" after setup, because nothing in the setup flow asks for an RSVP.
- A friend can finish setup in under 3 minutes by text if the model keeps to about 3 question turns. The email fallback path is close to 3 minutes and never asks who they're paying for.

## Findings

Severity: critical, high, medium, low. "Blocks Jan 9" means it should be fixed before the organizer starts the cabin trip.

### 1. Sign in with the email code (new and returning user)

| Criterion (spec section) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| New person enters email, types code, lands signed in (m0.md 4.1; CLAUDE.md fallback) | Pass | Phone: `/` > Sign in > email > code from Mailpit > lands on `/` in about 3 s automated. Desktop the same. Screens `1-phone-signin.png`, `1-phone-code.png`. | | no |
| Wrong code and bad email handled | Pass | "000000" shows "That code didn't work. Check it, or send a new one." `notanemail@x` shows "Enter a valid email address." | | no |
| Returning user, fresh browser, honors `next` | Pass | `/sign-in?next=/profile` lands on `/profile`. A signed-in visit to `/sign-in` redirects to `/`. | | no |
| Signed-out visits redirect to sign-in with `next` | Pass | `/profile`, `/chat`, `/dashboard/<id>`, `/setup/<id>`, `/import/<id>`, `/join/<t>` all go to `/sign-in?next=...`. The same on the preview for `/profile` (307). | | no |
| Invite link lands on the group "whichever method they used" (m0.md 4.2) | Partial | If the person taps the emailed link in a different browser (the in-app mail browser case the code exists for), sign-in works but `next` is lost: it lands on `/` ("You're not in a group yet") instead of `/join/<token>`, because `next` lives only in a cookie (`app/sign-in/actions.ts` `NEXT_COOKIE`). | medium | no |
| Email link points at the right host | Not verifiable here | On the mirror the email link goes to `http://127.0.0.1:3000/auth/confirm...` (local Supabase site URL), not 3100. Check that the staging/prod Supabase "Site URL" is the vercel.app address. | low | no |
| Loading state | Partial | For under 0.5 s after sign-in the home page is fully blank, with no header (the Suspense fallback on `app/page.tsx` is `<Page>{null}</Page>`). Screen `blank-after-signin.png`. | low | no |
| iMessage user who needs the web later | Fail | An iMessage user's account has only a placeholder address. If their `/l/` link has expired, the page offers "Sign in with email", and that creates a *second, unrelated* account that isn't in the group (`/setup/<gid>` and the group then 404 for them). Nothing links an email to a phone identity. See flow 4. | high | yes |

### 2. Home page

| Criterion | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Signed-out landing reads the name from config | Pass | "Quorum / Plan a group trip with your friends..." comes from `APP_NAME`. | | no |
| Signed-in home: groups, chat, profile, start a group | Pass | New user: "You're not in a group yet. Open the invite link your organizer sent, or start a group below." Organizer: lists "Lake weekend Organizer". No sideways scroll at 390 px. | | no |
| Flow guidance for a friend | Partial | A friend who signed in without an invite gets "Start a group", which invites them to create a second group by mistake. That's minor for the cabin trip because friends arrive by link. | low | no |

### 3. Organizer chat: create trip, add people, confirm, get the intro

| Criterion (spec section) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Organizer starts a trip; group and trip created as soon as there's a name; fixed dates are locked (7 steps 1-2) | Pass | Web chat "Quorum, help me plan a trip" > "Your trip is started. Who's coming?" Group "Lake weekend" was created with Mar 5 to 7 and status `dates_locked`. The same over fake iMessage, reply in about 1.5 s. | | no |
| Conversation stays in organizer mode to add invitees, read back, YES, intro (7 step 3; 16.4b) | Fail | Once the trip exists, `buildContext` (`lib/agent/context.ts` lines 74-77) sets mode `friend_setup` for an organizer whose own profile isn't complete, which is always true for someone who just texted in. A probe through `handlePrivateMessage` showed this context on the organizer's second turn ("Sam 415 555 0100, Ana..."): `mode: friend_setup`, `setup still needed: display_name, home_airports...`. The prompt then tells the model to run a friend's setup questions instead of `add_invitees`, YES and `get_intro_message`. The tools still work, so a strong model may cope, but the instructions point the wrong way. The db test (`tests/db/agent.test.ts` line 54) does every step in one turn, so it never catches this. | high | yes |
| Organizer's name in the intro | Fail | The organizer flow never asks the organizer's name. A texted-in organizer has `sender: (name not known yet)`, so the intro reads "Your organizer asked Quorum to help plan Cabin weekend..." (seen in the probe), and the organizer shows as "Someone" on the group page and dashboard. | medium | yes |
| `confirm_invitees` only on a clear YES (16.4b) | Partial | The regex in `lib/agent/tools.ts` line 70 accepts "yes but remove Ana", "Yeah no, wait", "Looks good except Sam", "correct me if wrong, add Bob" and "y?". It refuses "sure", "ok" and a thumbs-up. Because of the `\b` it only checks the first word. | medium | no |
| Add invitees, read back with last four digits | Not tested live | The mock agent can't call `add_invitees`. From code: numbers are masked by `maskPhone`, and nobody is contacted. The db test covers the tool. Needs the real model on the preview. | | |
| Intro is fixed text with link, private-details line, STOP line (7 step 4; 16.4; 16.4a direct) | Pass (text) / Partial (display) | Direct-mode text (probe): "Priya asked Quorum to help plan Cabin weekend. Quorum is helping us keep it organized. To set yourself up privately, tap this link: <link> Private details like your budget or visa situation go on your secure setup page, never in texts. Text STOP to Quorum anytime and it'll never message you again." In web chat it's attached as a `CopyField`, a one-line `<input>` (`components/copy-field.tsx`). At phone width the organizer can only see the first few words of a 380-character message before posting it. The voice is also mixed, because the organizer posts it themselves ("Priya asked Quorum... helping us"). | medium | no |
| Intro link (16.4c) | Partial | With iMessage configured the link is `/text/<invite token>`, and its second button "Set up on the web instead" is the group's open `/join` link. A forwarded intro therefore lets anyone join on the web, which contradicts section 7 ("A forwarded link alone never adds anyone"). The organizer's group page also says "Anyone with it can join." On the preview iMessage isn't configured (webhook returns 404 "Not configured"; `/text/<t>` shows only the web button), so today the intro would carry the `/join` link. | medium | no |

### 4. Friend chat: private setup, then the confirm page

| Criterion (spec section) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Invited number joins on first text; fixed opening with private-details line (16.4c; 16.4b) | Pass | Fake iMessage: confirmed invitee texts "Hi Quorum, set me up" > joins the group as member > reply starts "Hi! I'm Quorum, helping with Lake weekend. I'll ask a few quick questions here... Private details like your budget or visa situation go on your secure setup page, never in texts." The organizer typed "Sam" for this number, but the greeting doesn't use it. | low | no |
| Number not on the list (16.4c; 7 "who may join") | Fail (UX) | A stranger texting "Hi Quorum, set me up" joins nothing (correct) but gets the generic/organizer conversation. In the real prompt that means `organizer_trip_setup` ("Find out what the trip is..."). A friend whose number the organizer mistyped, or who texts from a second phone, gets asked to plan a trip. They get no "you're not on the list" message, and the organizer isn't asked (section 7 describes asking the organizer privately). | high | yes |
| Apple ID email senders | Fail (silent) | A message from `sam@icloud.com` is dropped with no reply (`lib/messaging/inbound.ts` line 39). Some iPhones send iMessage from the Apple ID email. The person sees nothing and doesn't know why. | medium | no |
| Answers saved as a draft only; link sent (7 steps 2-3; 16.4c) | Pass | "I'm Sam..." saves the draft and sends `http://.../l/<token>` on its own line. A plain GET (what a link preview does) didn't use it up. "Continue as" then landed on `/setup/<gid>`. Reusing the link shows "This link has expired". | | no |
| Confirm page prefilled and editable (7 step 3) | Partial | Name "Sam", airport "SFO", ski "Neither" and paying "Just me" were prefilled (`4-phone-setup.png`). **Activities did not show:** the draft held `["hiking"]` but the chip label is "Hiking". `TagsField` matches exact strings, so no chip is selected. Confirm still saved `activities: ["hiking"]` to the profile (checked in the database), as a value the person can't see or remove. The agent's tool schema has no list of allowed values for activities or dietary (`lib/profile/fields.ts` line 52 `tags()`), so any wording the model picks ("snowboarding", "hot tub", "veggie") disappears from the form but is stored. | high | yes |
| Nothing saved before Confirm; private fields only on the page (16.1; 16.4) | Pass | `saveSetupAnswers` refuses budget, visa and citizenship. The profile row was empty until Confirm. | | no |
| Confirm requires only what's needed | Fail (asks too much) | Citizenship is required ("Pick your citizenship." blocks Confirm) for a domestic cabin trip. Section 7 asks for a visa note only "if they're traveling internationally". The requirement comes from the M0 profile-complete rule. It's the one forced field on the page, it sits at the bottom of a page about 3 phone screens long, and the error shows by the Confirm button, not by the field. | medium | no |
| After Confirm: clear finish, RSVP, organizer notified (7 step 4; 16.4a) | Partial | It lands on `/groups/<gid>?setup=done`, but nothing on that page acknowledges `setup=done`. The friend is still "No answer" for the trip: neither the chat setup nor the confirm page asks "are you in?". In direct mode nobody is told the friend is set up (no group post, by design, and no 1:1 to the organizer). | medium | no |
| Expired link recovery (6; 16.4c "texting LINK gets a fresh one") | Fail | The expired page says "Send /link to the bot for a fresh one" (`app/l/[token]/page.tsx` line 34). Texting "/link" goes to the agent (verified: generic reply), and only bare "LINK" works. The wording "the bot" is Telegram-era. The other button, "Sign in with email", creates a separate account (flow 1). The page title "Welcome back / Continue as you" is shown to first-time friends whose name isn't saved yet. | high | yes |
| Daily cap holds up for 24 people (4; 16.4b) | Fail (capacity) | The cap counts *model calls* per group in a rolling 24 h (`lib/agent/spend.ts`; one row per call in `run.ts` line 109). A friend's setup is about 4 turns × 2 calls (tool plus reply), so about 8 to 10 calls. 24 friends come to about 200 to 240, plus the organizer's turns. If most friends set up on the evening of Jan 9, the group hits 200 and everyone gets "I've hit my limit for today... use the web app" for up to 24 h. iMessage friends don't have the web app address. | high | yes |

### 5. Profile page

| Criterion | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Autosave per field; survives reload (m0.md 6) | Pass | Name shows "Saved". Airport JFK, citizenship US and the "Snow tubing and sledding" chip all persist after reload. | | no |
| Validation: airport codes, no ID numbers | Pass | "XX1" > "Airport codes are 3 letters, like SFO." Visa note "Passport 123456789" > "Leave out passport, ID, card, and account numbers." | | no |
| Complete = name + airport + citizenship; banner on the group page | Pass | "Your profile is complete." Group page shows the amber "Finish your profile" until then. | | no |
| Web-fallback friend gives who they're paying for (7 "who's paying for whom") | Fail | Joining by `/join` sends a new member to `/profile?welcome=1`, which has no paying-for field. The dashboard then shows "Paying for: Not answered" for every fallback user, and the only fix is the chat. | medium | no |
| Delete account / leave group (m0.md 4.4, 5.7; PRD privacy) | Not built | No such control on `/profile`. Agent-poc section 10 marks Settings "planned, not built", and section 11 defers membership management, so this follows the spec. The PRD's "anyone can export or delete their data" promise isn't met for the cabin group. STOP is the only way out today. | low | no |
| Length | Partial | The welcome profile is long at phone width: basics, birthday, ski, 18 activities, 12 dietary, citizenship among about 250 countries, visa, phone, budget, then loyalty and about 32 cards. "Finish later" is the only button until it's complete. | low | no |

### 6. Booking import (paste, review, confirm)

| Criterion (m0.md 8; agent-poc 8, 10) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Every field shown editable; not-found marked | Pass | Airbnb fixture: trip name, Otter Lodge, Lake Harmony, Jan 29 to 31, 4200.00 USD, 6/11/16, 16:00/11:00, HMXJ4Q9T2A and notes all filled (`6-phone-import-review.png`). The failure case marks every field "Not found". | | no |
| Failure shows the same empty form with a message | Pass | Non-fixture text > "We couldn't read that automatically. Fill in the details below." | | no |
| Confirm disabled until dates | Pass | Disabled on the empty form; labels read "Start date (needed)". | | no |
| Nothing saved before confirm; first booking creates an imported, dates-locked trip | Pass | After confirm, the group page shows "Lake Harmony cabin weekend, Jan 29 to 31, 2027" and the booking. | | no |
| Later booking appends; outside-dates warning; trip dates unchanged | Pass | Car fixture: "These dates fall outside the trip (Jan 29 to 31, 2027). You can still save it." Both bookings are listed; trip dates unchanged. | | no |
| No card numbers stored | Pass | Hotel fixture's model notes contained a card number, and the form showed empty notes. Typing "Card 5555 4444 3333 1111" into Notes refused with "Leave out ID, card, and account numbers." | | no |
| Confirmation codes only to organizers | Pass (code) | Shown to the organizer on the group page and dashboard. `lib/core/bookings.ts` fills codes for organizers only. I didn't test a member's view with bookings in the browser. | | no |
| Feedback after save | Partial | After "Confirm and save" it goes back to the group page with no "Saved" notice. | low | no |
| Import from chat (agent-poc 8: `start_import`, `confirm_import`, review link) | Not built (by decision) | The prompt tells people to use "Import a booking" in the web app. This matches CLAUDE.md "pasted bookings", but agent-poc section 8 still describes the chat flow, so the spec should say it's deferred. Also, the prompt's label "Import a booking" doesn't exist: the buttons are "Add a booked trip" and "Add another booking". | low | no |
| Chat-created trip plus import | Partial | The cabin trip will probably be created by text first (`entry_mode = new`, per `startTrip`), so the booking import is a "later booking" and never sets dates. If the organizer didn't give dates in chat, the trip stays undated. The PRD calls the cabin trip the "imported" path. | medium | no |

### 7. Organizer dashboard

| Criterion (agent-poc 10; 16.6) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| In/maybe/out/no answer counts with names; setup status; paying-for; bookings with codes; read-only | Pass | "0 In, 0 Maybe, 0 Can't go, 2 No answer; 1 of 2 set up; Sam: Profile done · Paying for: Just themselves". Bookings show codes and beds. No sideways scroll at phone or desktop width (`7-phone-dashboard.png`, `7-desktop-dashboard.png`). | | no |
| Organizers only | Pass | A member gets 404 on `/dashboard/<gid>` and `/import/<gid>`. A plain 404 rather than "organizers only" is fine. | low | no |
| Shows who hasn't started (the point of the dashboard for 24 people) | Fail | It lists only group members. Confirmed invitees who haven't texted yet are invisible, so with 24 invited and 10 joined it reads "x of 10 set up". Members who joined but haven't confirmed have no display name and show as "Someone", even though the organizer typed their name on the invite list (`lib/core/dashboard.ts` line 51). By Jan 12 the organizer can't tell whom to chase. | high | yes |

### 8. Opt-out (STOP) and the iMessage adapter against the fake provider

| Criterion (3; 16.4c) | Result | Evidence | Severity | Blocks Jan 9 |
|---|---|---|---|---|
| Webhook secret, constant time | Pass | No header and wrong header both get 401 on the mirror. The preview returns 404 "Not configured" (no provider keys yet). | | no |
| Duplicate message IDs and stale messages skipped | Pass | Resending the same `message_handle` sent nothing; `date_sent` 20 minutes old sent nothing. | | no |
| STOP: one confirmation, opt-out, leaves the trip and group; nothing after | Pass | "Done. Quorum won't message you again, and you've been taken off the trip. Text START if you change your mind." The opt-out row exists, the friend's group and trip rows are gone, and a later "hello?" got no reply. | | no |
| "Stop asking me" isn't an opt-out | Pass | Went to the agent. | | no |
| Only organizer texts STOP | Partial | Stays organizer (correct per 16.4c), but still gets "you've been taken off the trip", which isn't true. | low | no |
| START reverses | Pass, with a note | "You're back on." The next text silently re-adds them to the group because the invite row is still confirmed. That's reasonable, but the organizer isn't told. | low | no |
| LINK gets a fresh link with no model call | Pass | "Here's your sign-in link. It works once, for 30 minutes:" plus the `/l/` link. "/link" does not work (flow 4). | | no |
| Group messages dropped in direct mode | Pass | A group message naming Quorum produced nothing. | | no |
| Contact cards keep only name and numbers | Not tested end to end | Unit tests cover `contactsFromVcard`. The mock server doesn't serve media. | | |

## Can a friend finish in under 3 minutes? (PRD goal; m0.md 6)

The automated runs took 8 s. The step counts below are what matter for a person:

- **iMessage path (direct mode):** tap the intro link in the group chat (1), tap "Text Quorum" (2), tap Send on the prefilled text (3), then answer about 3 rounds of questions by typing (name and airport; dietary and activities; ski and who you're paying for), tap the setup link (4), tap "Continue as you" (5). On the confirm page, scroll about 3 phone screens, choose citizenship from a list of about 250 countries (6, 7), optionally budget (8), and tap Confirm (9). That's 9 taps, 3 typed messages and 1 required field. Each model reply takes a few seconds, so roughly 2 to 2.5 minutes if the model groups its questions as the prompt says. It goes over 3 minutes if the model asks one question per turn, or if the friend hits a citizenship error at the bottom of the page. RSVP needs another step later.
- **Web fallback (email code):** open the link, type email, switch to the mail app, copy the code, come back, type it, tap Join, then the long profile page (name, airport, citizenship required), then "Done". That's about 10 taps and 3 to 4 typed fields plus an app switch, around 2.5 to 3.5 minutes. Paying-for and RSVP aren't collected.

## Where the spec is ambiguous or contradicts what was built

1. **Email code:** section 11 says the 6-digit code is dropped for the POC; section 16.1, CLAUDE.md and the build use Gmail codes as the fallback. Built: code.
2. **Budget:** section 2 says "about $5" of credit; section 14 and CLAUDE.md say a $10 limit.
3. **Group chat creation:** section 16.1 bullet 3 still says "Quorum creates the group chat with a fixed intro"; sections 7 and 16.4 say creating chats waits until after the cabin trip. Built: no creation.
4. **"<name> is all set":** sections 7, 9 and 16.1 promise it; under 16.4a direct mode (the default) nobody hears about a finished setup, not even the organizer privately.
5. **Screening on 1:1:** section 5 says 1:1 messages get a Haiku screen; 16.4b says private messages skip screening. Built: no screening.
6. **Expired link:** section 6 says to text "link"; the page says "Send /link to the bot".
7. **Who may join:** section 7 describes a group code and asking the organizer; 16.4c uses the invite list only and gives strangers the organizer conversation. Section 7 also says a forwarded link never adds anyone, while the intro and group page carry an open web invite.
8. **Visa or citizenship:** section 7 asks for a visa note only for international travel; the confirm page requires citizenship for everyone.
9. **Opt-out text:** section 3 says STOP "removes the person from the trip"; 16.4c says the only organizer stays.
10. **Booking import in chat:** section 8 specifies chat import tools; the prompt says it isn't available in chat yet. Neither section 16 nor CLAUDE.md says it's deferred.
11. **Entry mode:** the PRD calls the cabin trip "imported"; a trip started by text is saved as `new`.
12. **Daily cap:** section 4 says "agent runs per group"; the code counts model calls, at more than one per message.
13. **Dashboard:** section 10 says "who has and hasn't finished their profile", but it isn't clear whether that covers invited people who haven't joined. It matters for 24 people.
14. **Settings:** M0 acceptance 4.4 and 5.7 (delete account, leave group) are still in `m0.md`, while agent-poc section 10 marks them not built. Say whether the cabin trip needs them.

## Not tested

- **Real model behavior** (Sonnet tone, question grouping, invitee read-back, YES handling, refusals, injection resistance). I can't sign in on the preview, and the mirror uses a scripted mock. To check on the preview with the real model: an organizer's second message after `start_trip` (the mode bug), whether answers like "snowboarding" or "veggie" match the chip labels, and how many turns a friend's setup takes.
- **Real Sendblue, the `sms:` link opening Messages on iPhone, and Apple's link preview.** No provider is configured on the preview (webhook 404).
- **Group mode** (`MESSAGING_GROUP_MODE=group`). The mirror runs direct mode.
- **Contact cards over the webhook.** The mock server serves no media; unit tests cover parsing.
- **Gmail SMTP delivery on staging** (inbox not reachable).
- **The organizer steps `add_invitees`, `confirm_invitees` and `get_intro_message` through the UI** (the mock can't call them). I checked them with a scratch probe that called `handlePrivateMessage` with a scripted model against the local database, and by reading the code.

## Notes

- Screenshots and scripts are in `/tmp/claude-0/s/405640441555/scratchpad/qa-pm/` (for example `4-phone-setup.png`, `7-desktop-dashboard.png`, `8-phone-link-expired.png`).
- Test data created on the local mirror only: users `qa-pm-*@example.com`, fake numbers `+1555xxxxxxx`, and groups "Lake weekend" and "Cabin crew QA". I made no changes to the repo other than this file.
- To fetch the import fixture texts, I ran `npx tsx` once, which downloaded the `tsx` package from the npm registry into the npx cache. Nothing in the repo changed.
