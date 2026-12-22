# Agent POC spec: one core, two front doors

Status: approved by PM on 2026-12-06. Changed by PM on 2026-12-21: the agent channel is iMessage, not Telegram (section 16). Telegram is dropped. This replaces the agent direction in `docs/specs/m0-agent.md` (kept as the record of the iMessage design) and the email, Resend, and custom-domain parts of `docs/specs/m0.md` and `docs/specs/m0-plan.md` for the POC. Everything else in those documents still holds unless section 11 says otherwise.

## 1. Shape of the product

Quorum is one core with two front doors.

- **The core** is a set of backend actions: create a group, join a group, save a profile, set an RSVP, extract a booking, confirm a booking, list bookings, summarize RSVPs, issue a sign-in link. Each action lives once in `lib/core/`, checks permissions itself, and runs as the acting user, so row-level security applies underneath.
- **Front door 1, the chat agent.** Claude calls the core actions as tools. It runs in two channels, iMessage (1:1 threads and group chats, through a managed provider) and a web chat window in the web app. Both channels sit behind one channel adapter interface and share the same agent, system prompt, tools, and cost design.
- **Front door 2, the web app.** Screens call the same core actions through server actions.

No feature logic lives in the agent prompt or in a page. If the agent and a screen both do something, they call the same function. Switching iMessage providers means rewriting one adapter file, nothing else.

```
iMessage 1:1 / group ┐
                     ├─ channel adapter ─ agent (screen + reply) ─┐
Web chat window ─────┘                                            ├─ lib/core actions ─ Supabase (RLS)
Web app screens ──────────────── server actions ──────────────────┘
```

## 2. Budget and hosting

About $5 of Claude API credit and $0 for everything else.

| Service | Tier | Notes |
|---|---|---|
| Vercel | Hobby (free) | The app runs at the `vercel.app` address. No custom domain. The daily keep-alive cron fits Hobby's once-a-day limit. Hobby is for non-commercial use, which a POC is. |
| Supabase | Free, two projects (`quorum-staging`, `quorum-prod`) | The free tier allows two active projects. The keep-alive job stops them pausing. |
| iMessage line | Free sandbox for building; a paid line Jan 8 to 31 only with PM approval (section 16.4) | Apple has no official API; every provider runs real Apple hardware for us. |
| Anthropic | About $5 prepaid credit, with a spend limit set on the account | See section 4 for the per-message cost. |
| Email | Supabase's built-in sender, organizer fallback only | Resend and the custom domain are dropped. The built-in sender only delivers to people on the Supabase project's team, which covers you as organizer and nobody else, and that's fine because testers sign in through links (section 6). |

## 3. Channels

All channels implement one interface in `lib/providers/channels/`: `verify` (authenticate the webhook or web request), `parseIncoming` (a common message shape: sender handle, chat ID, whether it's 1:1 or a group, text, contact cards), `sendPrivate`, `sendToChat`, and `createGroupChat` (handles plus the first message). The iMessage provider is one file (`imessage-<provider>.ts`), web chat is `webchat.ts`, and `fake.ts` records everything for tests. iMessage has no tap buttons, so confirmations are "reply YES" or a link to the web app.

### iMessage

- **Webhook:** the provider calls `/api/channels/imessage`. The route checks the provider's signature on the raw body, rejects stale timestamps, and ignores a message ID it has already handled.
- **Number:** Quorum has one phone number. During the free test it's the sandbox's number on preview deployments (staging data). From Jan 8 it's the paid line on production.
- **Everyone in the cabin chat is on iPhone**, so the group is a real iMessage group, not SMS. iMessage caps a group at 32 people; 24 plus Quorum fits.
- **What reaches us in a group:** unlike Telegram, an iMessage line in a group receives every message. Plain code drops any group message that doesn't contain "Quorum" (or reply to it with a booking) before any model call, and nothing about a dropped message is stored or logged. Only messages that name Quorum go to Haiku screening. This gives the same privacy and cost as Telegram's privacy mode.
- **Contact cards:** when the organizer shares a contact in the 1:1 thread, the adapter keeps only the name and phone numbers and discards the rest of the card (emails, addresses, birthdays, photos).
- **Opt-out:** a message that is an opt-out keyword (STOP, UNSUBSCRIBE, CANCEL, END, QUIT, OPT OUT, REVOKE; any case, punctuation or emoji, optionally with "please"), in any thread, adds the number to `messaging_opt_outs`. STOP stops texts only: the person stays on the trip and can keep using the web, and leaving is a separate action on the trip page (PM decision D4, Dec 21). Organizers see "texts off" next to their name. Every send checks the opt-out list first, in the adapter, so no code path can message an opted-out number. Quorum sends one confirmation, only in a 1:1 thread.

### Web chat

- A chat panel at `/chat` (and a button on every trip page) for signed-in users. Requests go to `/api/channels/webchat`, authenticated by the normal web session.
- It's always a private, one-person conversation, so it counts as a private channel. An organizer can see organizer-only details here.
- It runs the same conversations as iMessage 1:1 threads (organizer trip setup, a friend's private setup), so both can be tested for free on any preview before the iMessage line exists.
- Replies come back as one response (no streaming in the POC).

## 4. Cost design

**Two models, constants in `lib/config.ts`:**

| Constant | Model | Job |
|---|---|---|
| `SCREEN_MODEL` | `claude-haiku-5-5` | Reads each incoming message and decides whether the agent should act and roughly what it's about |
| `AGENT_MODEL` | `claude-sonnet-5-5`, effort `low` | Writes replies and calls tools |
| `IMPORT_MODEL` | `claude-opus-5-5`, effort `low` | Booking extraction, unchanged from the approved plan (renamed from `CLAUDE_MODEL`) |

**Screening.** Every message that reaches us first goes to Haiku with a short fixed prompt. It returns JSON: `act` (true or false), `intent` (`rsvp`, `whos_in`, `bookings`, `import`, `profile_link`, `help`, or `other`), and a one-line reason. If `act` is false, nothing else happens and nothing is sent. This catches mentions that aren't requests ("lol @QuorumBot is useless"). Slash commands with a clear meaning (`/rsvp in`) skip screening and go straight to the core action, with no model call at all.

**Prompt caching.**
- The system prompt and the tool definitions form a fixed prefix, marked for caching, on both models.
- Anything that changes per message (trip state, sender, the message itself) comes after the cached part, so cache reads stay valid across messages.
- If the prefix is shorter than a model's minimum cacheable size, caching silently doesn't apply. I'll check `cache_read_input_tokens` in the logs during the POC and pad or merge prompts if needed.

**Guardrails on spend:**
- A daily cap on agent runs per group (default 200), stored in the database. When it's hit, the bot replies once that it's resting until tomorrow.
- At most 5 tool rounds per message.
- The Anthropic account's own spend limit as the backstop.

**Estimate per 100 group messages** (privacy mode on, a busy planning chat):

| Step | Count | Tokens each (approx.) | Cost |
|---|---|---|---|
| Group messages that never reach us | 85 | 0 | $0.00 |
| Haiku screens | 15 | 1,500 cached + 300 new input, 60 output | about $0.001 total |
| Sonnet replies, including tool calls | 12 | 4,000 cached + 1,500 new input per call, about 2 calls, 500 output including thinking | about $0.14 total (about $0.012 each) |
| Opus booking extraction | 1 | 3,000 input, 400 output | about $0.02 |
| **Total** | | | **about $0.16** |

On these numbers, $5 covers roughly 3,000 group messages, or about 400 agent replies. That's well beyond what a POC with a handful of testers will use. Prices are the published per-token rates (Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10 with cache reads at $0.10, Opus 5.5 $4/$20, all per million tokens).

## 5. When the agent speaks

| Trigger | How it's detected | What happens |
|---|---|---|
| A 1:1 iMessage or web chat message | Every message in a private thread is addressed to Quorum | Haiku screen, then Sonnet if `act` is true. Setup conversations in progress skip screening |
| Named in a group chat | The group message contains "Quorum" | Haiku screen, then Sonnet if `act` is true |
| A booking confirmation or listing | Pasted in a 1:1 thread, or in the group with "Quorum", and Haiku returns `intent: import` | The agent runs the import flow (section 8) |
| Scheduled nudge | Designed, not built in the POC | Not in scope |
| Ordinary banter | Group messages without "Quorum" are dropped by plain code before any model call. Elsewhere, Haiku returns `act: false` | No reply |
| STOP | Exact match, plain code | Opt-out (section 3), no model call |

Guardrails in code:
- In a group, never more than one agent message in a row without a human message in between.
- At most 10 group messages per hour.
- A pasted link with no text gets a reply that the bot can't open links yet and asks for the listing or confirmation text.

## 6. Identity and sign-in

- **iMessage:** the phone number (E.164) is the identity. The first time a number texts Quorum, the server creates the account and stores the number in `channel_identities`. The phone number sits in the organizer-only tier, like the profile phone field.
- **Session for an iMessage user:** Supabase needs an email or phone to make a session, so each iMessage user gets an internal placeholder address (`im-<digits>@users.invalid`). The `.invalid` domain can't receive mail. The server mints a session for it through the admin API without sending anything. The placeholder is never shown and never mailed (the code refuses `.invalid` addresses on every sending path).
- **How the agent acts as a user:** the server opens a short-lived session for the sender, so every core action runs as that person and row-level security applies. The agent never uses the admin key for feature actions.
- **Links from the agent to the web app:** single-use link tokens, as built: only the hash is stored, 30-minute expiry, and the link opens a "Continue as <first name>" page so iMessage's link preview can't use it up. An expired link tells the person to text Quorum "link" for a new one.
- **Web chat:** the existing web session.
- **Web app fallback:** the 6-digit Gmail code sign-in, as built, for anyone who can't use the link.

## 7. Onboarding in iMessage

**Organizer (1:1 thread):**
1. The organizer texts Quorum's number, for example "Quorum, help me plan a trip." Quorum replies in the same 1:1 thread and asks the basics: what the trip is, when, and a rough budget per person.
2. Quorum creates the group and the trip as soon as it has a name. Dates and budget are filled in as they're answered. A trip with fixed dates is created with its dates locked.
3. The organizer adds people by sharing contact cards or typing names and numbers. Quorum reads the list back ("Here's who I have: ... Reply YES to start the group chat, or tell me what to change") and contacts nobody until the organizer replies YES.
4. Quorum creates a new iMessage group chat with the organizer and everyone on the list. The first message is a fixed template, not model-written: "<Organizer> asked me to help plan <trip>. I'm Quorum. To set yourself up privately, tap this link: <link>. Reply STOP and I'll never message you again."
5. The link is an https page on our site carrying a short group code. It opens Messages in a 1:1 thread with Quorum, prefilled with "Hi Quorum, set me up (ABC123)". An https link is used because iMessage reliably makes https links tappable; a bare `sms:` link may not be. The sandbox test confirms which works.
6. Quorum never cold-texts a friend 1:1. Every 1:1 thread with a friend starts with the friend texting first.

**For the cabin trip (PM, 2026-12-21): the existing-chat path below is the one we build and use. Creating group chats (steps 4 and 5 above) waits until after the cabin trip.**

**Second path, an existing group chat:** the organizer adds Quorum's number to the group chat they already have and says "Quorum, help us plan." Quorum asks the organizer in a 1:1 thread to confirm (that thread starts from the organizer's own text), then posts the same intro in the group.

**Who may join:** a friend's setup text carries the group code. On the first path, Quorum checks the number is on the organizer's confirmed list. On the second path, it checks the number against the provider's participant list for that chat if the provider offers one; otherwise it asks the organizer privately ("Sam, +1 ..., wants to join the cabin trip. Reply YES to add them"). A forwarded link alone never adds anyone.

**A friend's private setup (1:1 thread):**
1. Quorum asks, one or two questions at a time: home airport, dietary needs, activities, budget comfort, a visa note if they're traveling internationally, and who they're paying for (just themselves, themselves plus named others, or someone else is covering them).
2. Answers are kept as a draft (`profile_drafts`, structured fields only, deleted after confirming or after 7 days). Nothing goes into the profile yet.
3. Quorum sends a sign-in link to `/setup/<group>`: everything it understood, prefilled and editable, plus "who you're paying for". The person fixes anything and taps Confirm. Only then are the profile and the trip membership written.
4. Quorum posts only "<first name> is all set" in the group chat. Nothing else about a person ever goes to the group.

**Who's paying for whom:** a new field on trip membership, not the profile: `paying_for` is `self`, `self_plus` (with the names of the others, linked to members when they match), or `covered` (with who covers them, when known). Cost splitting and Splitwise read it in later milestones. The dashboard shows it.

**Google Calendar:** see section 16.5. Not on the confirm page for the cabin trip.

## 8. Tools mapped to core actions

| Tool | Core action | Who | Output channel |
|---|---|---|---|
| `get_rsvps` | `trips.rsvpSummary` | Any member | Same chat |
| `set_my_rsvp` | `trips.setRsvp` (sender only) | Any member | Same chat |
| `list_bookings` | `bookings.list` (no confirmation codes) | Any member | Same chat |
| `start_import` | `imports.extract` (the existing Opus extraction), saved as a pending import of extracted fields only | Any member | Same chat |
| `confirm_import` | `imports.confirm` | Organizers | Same chat |
| `send_profile_link` | `links.issue` and a private message | Anyone for themselves, in their own 1:1 thread | Private |
| `start_trip` | `groups.create` plus `trips.create` (name, dates, rough budget) | The organizer, 1:1 | Private |
| `add_invitees` / `confirm_invitees` | `invitees.add`, `invitees.confirm` (names and numbers only) | Organizers, 1:1 | Private |
| `create_group_chat` | `channels.createGroupChat` with the fixed intro, only after `confirm_invitees` | Organizers | New group chat |
| `save_setup_answer` | `drafts.save` (one field at a time, validated like the profile form) | The sender, 1:1 | Private |
| `send_setup_link` | `links.issue` for `/setup/<group>` | The sender, 1:1 | Private |
| `send_import_review_link` | `links.issue` for the import review form | Organizers | Private |

The pasted booking flow, end to end:
1. A member tags the bot with a pasted confirmation. Haiku screens it as `import`.
2. Sonnet calls `start_import`. The core runs the Opus extraction, discards the raw text, and stores the extracted fields as a pending import.
3. Quorum replies with the summary (name, dates, total cost, beds) and "Reply YES to save it, or I'll send you a link to fix it." The confirmation code is never posted in a group.
4. YES is handled by plain code: if the sender is an organizer and the dates are present, it calls `imports.confirm`. If dates are missing, Quorum privately sends the organizer the review link instead. A non-organizer's YES gets a short "only organizers can confirm" reply.
5. If there's no trip yet, the first confirmed booking creates one (imported, dates locked), named from the booking. The POC allows one active trip per group.
6. Later bookings append to the trip and never change its dates, with the out-of-dates warning in the thread.

Long pastes: pastes over 20,000 characters get the web import form instead.

Untrusted text: pasted bookings and chat messages are untrusted. Permissions come from the verified sender, never from the model. Private messages use fixed templates, and the model can't choose who receives a private message beyond the sender and the group's organizers.

## 9. Privacy

- Organizer-only data (budget comfort, visa notes, citizenship country, phone, confirmation codes) never goes to a group. If a request needs it, the bot sends it to the organizer privately and posts "Sent you the details privately" in the group. Web chat is private, so organizers can see these there.
- Sign-in links always go privately.
- Stored about iMessage: phone numbers (organizer-only tier), first names, the group chat ID, opt-outs, setup drafts until confirmed, the agent's own outbound messages, and pending actions. Not stored: anyone's message text, including pasted bookings (discarded after extraction) and group messages that don't name Quorum (dropped unread by the model). From a contact card, only the name and number are kept.
- Nothing personal is ever posted in a group thread. The only per-person group message is "<first name> is all set".

## 10. Web app

| Screen | Status | Calls |
|---|---|---|
| Profile form (autosave) | Planned in `m0-plan.md`, not built yet | `profiles.save`, the same action the agent's profile link lands on |
| Import review form | Planned, not built | `imports.extract`, `imports.confirm` |
| Settings (leave group, delete account) | Planned, not built | `membership.*` |
| **Web chat window** | New | `/api/channels/webchat`, then the agent |
| **Organizer dashboard**, one page per trip, read-only | New | `trips.rsvpSummary`, `profiles.completionForGroup`, `bookings.list` (with codes, organizers only) |

The dashboard shows in, out, maybe, and no answer with names; who has and hasn't finished their profile; and the trip's bookings. It's read-only for the POC.

## 11. Reuse per front door, and what changes

**Reused by both front doors:**
- `lib/core/`: every feature action. New, but it's the plan's server actions moved out of pages.
- The schema, RLS, and helper functions from `m0-plan.md` (profile tiers, groups, members, removals, trips, bookings, booking codes).
- The Opus import extractor and the money and date logic.
- `lib/config.ts`, the Supabase clients, and the keep-alive job (already built).
- The link-token sign-in.

**Web app only:** the screens in section 10.

**Agent only:** the channel adapters, the screening and agent loop in `lib/agent/`, the tool definitions (thin wrappers over core actions), and the system prompt in `docs/agent/system-prompt.md`.

**Changes to the approved plan:**
- **Sign-in:** link tokens from the agent become the main sign-in. The email magic link stays only as your fallback, on Supabase's built-in sender. The 6-digit email code, Resend, and the custom domain are dropped for the POC.
- **Invites:** joining happens through the iMessage group intro link and the 1:1 setup. The web invite link stays as the fallback.
- **Schema additions:** `channel_identities` (user, channel, external ID such as the phone number), `group_channels` (group, channel, external chat ID), `link_tokens` (hash, user, destination, expiry, used at), `pending_imports` (extracted fields only, 24-hour expiry), `agent_runs` (for the daily cap and cost logging: model, tokens, cached tokens). All get RLS, and the agent writes through core actions.
- **Config:** `CLAUDE_MODEL` becomes `IMPORT_MODEL`, plus `SCREEN_MODEL` and `AGENT_MODEL`.
- **Membership management** (promote, remove, re-add, delete group): stays specced but isn't built for the POC. The schema supports it.
- **Added on 2026-12-21:** `invitees` (group, name, phone, confirmed), `profile_drafts`, `messaging_opt_outs`, and `trip_members.paying_for`. All with RLS.
- **Deferred from the POC:** groups with more than one active trip, scheduled nudges, and calendar sync.

## 12. Build plan and timeline

Each step is a pull request with tests: unit tests for logic, Playwright for each web flow, and agent tests against mocked Claude and a fake iMessage provider.

| # | Contents | Days |
|---|---|---|
| 1 | Schema, RLS, helper functions, RLS test suite, `lib/core` skeleton | 2 |
| 2 | Link-token sign-in, email fallback, session handling | 1 |
| 3 | Profile form and completion logic | 1 |
| 4 | Import: Opus adapter with fixtures, money conversion, review form, confirm, append | 1.5 |
| 5 | Agent: screening, the loop, tools, prompt caching, spend caps, web chat window | 2 |
| 6 | iMessage adapter, webhook, group chat creation, intro link, opt-out (was Telegram; see section 16) | 3 |
| 7 | Organizer dashboard | 0.5 |
| 8 | Live test in a real iMessage group with a few phones, then fixes | 1 |

**Total: about 12 working days (original estimate; current dates in section 16.6).** Starting Dec 7, the POC is done around Dec 18.
- The web pieces (steps 1 to 4 and 7) land by about Dec 12.
- The agent works in web chat around Dec 14.
- Dec 21 stays the hard backup.
- If time runs short, I cut in this order: the per-group daily cap UI, the web chat polish, then the dashboard. Never import.

## 13. What I need from you

The full, ordered setup steps, with every environment variable by name and environment, are in [`docs/setup-checklist.md`](../setup-checklist.md). Never paste any value in chat.

## 14. PM decisions (2026-12-06)

Items 1, 3 and 5 are superseded by section 16 for Telegram; the placeholder-address rule in item 3 now applies to iMessage users.

1. The cabin trip uses the web app and the organizer dashboard. The Telegram POC runs with 4 to 6 testers on a test trip. The cabin group doesn't move to Telegram.
2. One active trip per group in the POC.
3. Placeholder emails for Telegram users are approved. They're never shown in the UI and never used to send mail. Code enforces both: display code never reads a user's auth email, and any email-sending path refuses addresses ending in `.invalid`.
4. The Anthropic spend limit is $10.
5. The first live test confirms two Telegram behaviors and reports the results: mentions reach the bot with privacy mode on, and a non-admin bot doesn't receive other group messages.

## 15. Revised plan (2026-12-21, morning; timeline superseded by section 16.6)

PM direction: build continuously without review stops between features, stop only for irreversible steps or real product decisions, stay on one branch for the whole POC, and have the cabin group onboarded by Jan 15 for the Jan 29 trip.

Decisions made in engineering:
- The Telegram bot runs on preview deployments against the staging database. The cabin trip doesn't use Telegram, so production needs no bot.
- The trip and booking lookup helpers now answer only for the caller's own groups (migration `20261221000000`).
- A GitHub scheduled job keeps the staging project from pausing; Vercel Cron covers production.
- The web app ships first because the cabin trip depends on it; the agent and Telegram follow.

| Dates | Work |
|---|---|
| Dec 21 to 22 | Sign-in and joining, profile form. First preview link once setup is done |
| Dec 23 to 26 | Import: Opus adapter, review form, confirm, append |
| Dec 27 | Organizer dashboard. Web app complete |
| Dec 28 to 29 | Security review, PM review, merge to `main`, production live |
| Dec 30 to Jan 2 | Agent in web chat |
| Jan 3 to 5 | Telegram adapter on preview |
| Jan 3 to 4 | Organizer imports the cabin booking in production |
| Jan 5 | Cabin invites go out |
| Jan 6 to 9 | Telegram live test with 4 to 6 testers; report the two behaviors |
| Jan 10 to 15 | Fixes and buffer. Cabin onboarding deadline Jan 15 |

## 16. iMessage instead of Telegram (PM, 2026-12-21)

### 16.1 What changed

- The agent channel is iMessage. Telegram and its setup items are dropped. Web chat stays as the second channel.
- The cabin trip now onboards through iMessage (everyone in its group chat is on iPhone), with the web app and Gmail codes as the fallback.
- Onboarding follows section 7: the organizer sets up the trip 1:1, confirms the list, and Quorum creates the group chat with a fixed intro. Adding Quorum to an existing chat is the second path. No cold 1:1 texts.
- Each friend sets up privately 1:1, then confirms on a web page. Nothing is saved before Confirm. The group only ever sees "<name> is all set".
- Who's paying for whom is a new trip membership field.
- Cost rule: nothing that costs money, or auto-converts to paid, without a written approval request and the PM's explicit "approved".

### 16.2 Design kept from `m0-agent.md`

The managed-provider approach, the adapter boundary, signed webhooks, the hand-written agent loop with 5 tool rounds, the injection test fixture, and the live test with real phones before the cabin group sees anything. What's different from that design: Quorum creates the group chat rather than only being added, friends always text first, and setup confirms on the web.

### 16.3 Free test plan

Stage 1, no provider at all (free, on every preview):
1. Both 1:1 conversations run in web chat: the organizer's trip setup and a friend's private setup through to the confirm page.
2. The iMessage adapter is tested against `fake.ts` with recorded webhook payloads: the webhook secret check, duplicate message IDs, contact cards, STOP, the group "Quorum" filter, the intro, and "<name> is all set".
3. Playwright covers the confirm page and the dashboard. Unit tests cover the setup-answer validation and `paying_for`.

Stage 2, free provider tiers (on preview, staging data, our own phones). None needs a card or turns into a paid plan:
- **Linq Hobby** ($0, set up through its CLI): 20 lifetime contacts, inbound only, no group chats. Tests the 1:1 conversations when people text first.
- **Photon Free** ($0): up to 25 users, 1:1 only. Photon's free and Pro plans use shared numbers: each person's phone number is registered first and gets its own assigned Quorum number, which they must text first. Tests the 1:1 conversations, but not the single-number experience.
- **Sendblue Free** ($0, no card): 10 verified contacts, webhooks included, each contact texts first. This is the same vendor and API as the paid candidate, so it's the closest test of production. It also tells us whether a shared sandbox line can be added to a test group chat and receive its messages.

What stage 2 checks: organizer 1:1 setup from a real iPhone with a shared contact card; a friend's setup through the sign-in link (and that iMessage's preview doesn't use it up) and the confirm page; the intro link opening Messages prefilled; STOP; the webhook secret on real traffic.

What only the paid line can show: being added to the real 24-person chat and receiving its messages reliably. That's tested on Jan 8 with three or four phones in a new test chat before Quorum joins the cabin chat.

### 16.4 Provider for the cabin trip (PM, 2026-12-21)

- Linq is out for the cabin trip, since Quorum won't create the group chat.
- Paid candidate: Sendblue's AI agent line ("Production", $100 a month per line, no per-message fees). Its docs say AI agent plans "can only respond to group chats that the number has been added to — they cannot create new group chats," which is exactly the existing-chat path. Group messages arrive at the webhook with a `group_id` and the participant list.
- Inbound-first fits: the organizer texts first, every friend texts first, and group posts go only to the chat Quorum was added to.
- Webhooks authenticate with a shared secret in a header, not a signature. The route compares it in constant time over HTTPS.
- Sendblue's August 2026 security incident: a flaw in its Firestore security rules was reported on July 31 and fixed that day; unauthorized access to some conversation records happened on July 7 and 10, possibly including message content, phone numbers, contact details, and line associations. Sendblue said on Aug 5 its investigation was still active. Because message content sits with the provider, budget comfort, the visa note, and citizenship are asked on the web confirm page only, never in iMessage (PM, 2026-12-21). The group intro and the first 1:1 setup message both say "Private details like your budget or visa situation go on your secure setup page, never in texts."
- Fallback with no group presence: Photon Pro ($25 a month, up to 100 users, shared numbers, 1:1 only). Not recommended: Photon Free already covers 25 users, and the web app with Gmail codes is a free fallback with one link for everyone.
- Approved (PM, 2026-12-21): one Sendblue AI Agent Production line, $100 a month, Jan 8 to Jan 31. The PM buys it.

### 16.4a Group mode or 1:1 mode (PM, 2026-12-21)

- `MESSAGING_GROUP_MODE` picks the mode with no code change. `group`: Quorum reads messages that name it in the cabin chat and posts "<name> is all set." `direct` (the default when unset): Quorum never posts in a group; the organizer posts the intro and setup link in the cabin chat and friends text Quorum privately.
- Group mode is used only if a Sendblue sandbox number can be added to a test group chat and read and post there. If group access isn't confirmed by Jan 5, the cabin trip runs in direct mode.
- Possible alternative, not planned: Blooio. It has a groups API (v4, released January 2026). Its reply-only AI agent number is $98 a month, but its docs don't say whether that plan includes group chats, and its blog says the agent plan has no outbound group chats. The dedicated plan that clearly covers groups is about $289 a month. Buying a number through its API needs identity checks and staff approval.

### 16.4b How the agent runs (built 2026-12-21)

- Private messages (web chat now, iMessage 1:1 later) go straight to Sonnet with the tools. Haiku screening runs only on group messages, in group mode.
- The web chat is a server action (`app/chat/actions.ts`); nothing the person types is stored. Messages show only in the open page.
- Conversation state is structured: the trip, the invite list, the setup draft, plus the agent's own last message (`agent_threads`, owner-only). The next turn gets that last message in its context block.
- The loop is hand-written (`lib/agent/run.ts`): at most `AGENT_MAX_TOOL_ROUNDS` tool rounds, every model call logged to `agent_runs`, and a 24-hour cap per group (or per person before they have one) checked before any call.
- Links and the intro text are attached by code from tool results; the model never types a URL. A friend's first setup reply opens with fixed text that includes the private-details line.
- `confirm_invitees` runs only when the organizer's own latest message is a clear yes.

### 16.4c iMessage adapter (built 2026-12-21, against a recording fake)

- `lib/providers/channels/imessage-sendblue.ts` parses Sendblue's documented receive webhook and sends through `/api/send-message` and `/api/send-group-message`. Tests run the same adapter over a recording fetch (`fake.ts`), and e2e runs it against the local mock server.
- Webhook `/api/channels/imessage`: checks the shared secret in constant time (header name configurable until the sandbox shows the real one), answers at once and handles the message after responding, skips provider message IDs it has seen (`channel_messages_seen`, IDs only, kept three days), and ignores messages more than 15 minutes old. Sendblue sends no timestamp signature, so the staleness check uses `date_sent`.
- Every private send goes through `guardOptOuts`, which fails closed if the opt-out list can't be read.
- An opt-out keyword alone in a message: one confirmation in the 1:1 thread ("won't text you again; you're still on the trip"), then the number goes on the opt-out list. Trip membership doesn't change (D4). START reverses it, because the person texts first.
- Joining by the web invite link creates a join request; the person sees nothing of the group until an organizer approves it on the dashboard (D2). People on the checked invite list join by texting with the group's code and are in right away.
- Who joins (changed 2026-12-21 after QA security finding C1): a number joins a group only when its own text carries that group's code and the number is on that group's confirmed invite list. The intro's `/text/<token>` page prefills "Hi Quorum, set me up. Code <token>", so tapping the link and sending is the person choosing the trip. Being on a list alone never adds anyone: before this change, anyone could list any number in a group of their own and pull that person in silently. A listed number that texts without the code, and is in no group yet, gets a fixed reply pointing to the link, with no model call; a code from an unlisted number gets "This number isn't on that trip's list yet." The code is stripped before the model sees the text.
- Organizer tier is per group (same fix): an organizer sees a member's phone, citizenship, visa note and budget comfort only for a group where that member confirmed setup on the web page (`private_shares`), and only while the member is still in it.
- The intro's link is `/text/<invite>` once iMessage is set up: a page whose button opens Messages with "Hi Quorum, set me up" ready to send, plus the web invite as a fallback.
- In iMessage, `send_setup_link` sends a single-use sign-in link (`/l/<token>`), and texting LINK gets a fresh one with no model call.
- Contact cards: only the name and phone numbers reach the agent, as `[Shared contact: ...]` lines.
- Group messages: dropped in 1:1 mode. In group mode, they're dropped unless they name Quorum as a word, and a group message never creates an account. Group replies come with the existing-chat path (Jan 3 to 7).

### 16.5 Google Calendar connect

What Google requires for an app that isn't verified:
- The OAuth consent screen stays in Testing. Only people added by Gmail address as test users (up to 100) can connect, so the organizer would collect and enter 24 addresses in Google Cloud console, and only people on Google Calendar can use it.
- Each person sees a "Google hasn't verified this app" screen and has to tap through it.
- In Testing, Google expires the connection after 7 days, so an ongoing sync needs people to reconnect weekly.
- Leaving Testing for a calendar scope needs Google's verification, which needs a privacy policy on a domain we own. The `vercel.app` address can't be verified as ours, so that means a custom domain, which costs money and needs approval.

Superseded (PM, 2026-12-22): real Google Calendar is on in production for the cabin trip; Preview stays on the fake so testers never count toward the cap. The app is published In production without verification, so there's no test-user list and no 7-day expiry; everyone taps through the unverified-app screen, and Google caps it at 100 users. It asks for free/busy only, plus read-only events when someone turns on the smarter read (titles read in memory, never stored). iCal links and texting free days stay as the backup. Setup: `docs/google-calendar-setup.md`.

Earlier decision (PM, 2026-12-21), kept for the record: build it right after the cabin trip. The cabin dates are fixed, so free/busy data does nothing for this trip, and the test-user steps would add friction to the onboarding we most need to go smoothly. Calendar sync is also a later milestone in the PRD. When it's built it reads free/busy only, never event titles.

### 16.6 Timeline (from 2026-12-21)

| Dates | Work |
|---|---|
| Dec 21 | Import done. Spec, checklist, timeline updated |
| Dec 22 | Organizer dashboard (with RSVPs, setup status, who's paying for whom) |
| Dec 23 to 27 | Agent core in web chat: screening, Sonnet loop, tools, organizer trip setup, friend setup, drafts, confirm page, `paying_for`, opt-outs. iMessage adapter against the fake provider |
| Dec 28 | You: sign up for the free tiers (checklist step 2) |
| Dec 28 to 29 | Security review, merge to `main` (I'll ask first), production live with web chat |
| Dec 29 to Jan 2 | Free tier test, stage 2, on preview |
| Jan 3 to 7 | The existing-chat path, "is all set", group opt-out, fixes from the free tier test |
| Jan 8 | Paid line starts, if approved. Live test with three or four phones in a test group chat |
| Jan 9 | You add Quorum to the cabin chat and text it to set up the trip |
| Jan 9 to 15 | Friends set up. I watch the dashboard and fix. Fallback for anyone stuck: web invite link and Gmail code |
| Jan 15 | Everyone onboarded |
| Jan 16 to 28 | Cabin booking imported, RSVPs, fixes |
| Jan 31 | Cancel the paid line |

Creating group chats is built after the cabin trip. If time runs short, I cut web chat polish first. Never the 1:1 setup or the confirm page.

## Sources

- [Linq: create a chat](https://docs.linqapp.com/api/resources/chats/methods/create/), [Linq: group chats](https://docs.linqapp.com/guides/chats/group-chats/)
- [Sendblue: group messages](https://docs.sendblue.com/getting-started/groups/), [Sendblue: group messaging](https://www.sendblue.com/features/group-messaging)
- [Blooio API reference](https://docs.blooio.com/), [Blooio pricing announcement](https://salestechstar.com/?p=262270)
- Price comparisons (several vendor-written): [flow.engineer](https://flow.engineer/blog/imessage-api-pricing), [Tuco](https://tuco.ai/blog/imessage-api-pricing-comparison-2026), [chert.dev](https://chert.dev/blog/best-imessage-api-for-ai-agents), [Osis](https://comms.osis.co/compare/imessage-api-providers)
- Telegram sources from the earlier design are in git history.
- Claude model prices: Anthropic's published rates for Haiku 5.5, Sonnet 5.5, and Opus 5.5.
