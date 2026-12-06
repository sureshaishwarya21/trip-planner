# Agent POC spec: one core, two front doors

Status: approved by PM on 2026-12-06. This replaces the agent direction in `docs/specs/m0-agent.md` (kept as the record of the iMessage design) and the email, Resend, and custom-domain parts of `docs/specs/m0.md` and `docs/specs/m0-plan.md` for the POC. Everything else in those documents still holds unless section 11 says otherwise.

## 1. Shape of the product

Quorum is one core with two front doors.

- **The core** is a set of backend actions: create a group, join a group, save a profile, set an RSVP, extract a booking, confirm a booking, list bookings, summarize RSVPs, issue a sign-in link. Each action lives once in `lib/core/`, checks permissions itself, and runs as the acting user, so row-level security applies underneath.
- **Front door 1, the chat agent.** Claude calls the core actions as tools. It runs in two channels, a Telegram group and a web chat window in the web app. Both channels sit behind one channel adapter interface and share the same agent, system prompt, tools, and cost design.
- **Front door 2, the web app.** Screens call the same core actions through server actions.

No feature logic lives in the agent prompt or in a page. If the agent and a screen both do something, they call the same function. Adding iMessage later means writing one more channel adapter, nothing else.

```
Telegram group / DM ─┐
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
| Telegram Bot API | Free | Official API, no per-message cost. |
| Anthropic | About $5 prepaid credit, with a spend limit set on the account | See section 4 for the per-message cost. |
| Email | Supabase's built-in sender, organizer fallback only | Resend and the custom domain are dropped. The built-in sender only delivers to people on the Supabase project's team, which covers you as organizer and nobody else, and that's fine because testers sign in through links (section 6). |

## 3. Channels

All channels implement one interface in `lib/providers/channels/`: `parseIncoming` (turn a webhook or web request into a common message shape), `verify` (authenticate the request), `sendToChat`, `sendPrivate`, and `sendButtons` (a message with tap buttons, for confirmations). Telegram is `telegram.ts` and web chat is `webchat.ts`. iMessage would later be one more file.

### Telegram

- **Webhook:** Telegram calls `/api/channels/telegram` and includes a secret we set when registering the webhook (Telegram sends it in the `X-Telegram-Bot-Api-Secret-Token` header). Requests without it are rejected.
- **Bots can't message someone first.** A Telegram bot can only send a private message to someone who has opened a chat with it and pressed Start. Onboarding works around this with a deep link (section 7).
- **Group size:** Telegram groups hold far more than 24 people, and anyone can join with any phone.

**Privacy mode, decided: on.** In a group, privacy mode controls what the bot receives.

| | On (Telegram's default) | Off |
|---|---|---|
| What the bot receives | Commands (`/start`, `/rsvp`), messages that mention the bot by @username, replies to the bot's own messages, and join or leave notices | Every message in the group |
| Pasted bookings | Caught only when someone tags the bot or replies to it with the booking | Caught automatically |
| Our server sees banter | Never | Always, then discarded |
| Claude cost per 100 group messages | About $0.16 (section 4) | About $0.17: screening the other 85 messages with Haiku adds about 1 cent |

The cost difference is small, because Haiku screening is cheap. The real reason for "on" is privacy: the group's conversation never leaves Telegram. The tradeoff is that people have to tag the bot when they paste a booking, which the intro message teaches.

One setup rule: the bot must not be made a group admin. Admin bots receive every message even with privacy mode on.

### Web chat

- A chat panel at `/chat` (and a button on every trip page) for signed-in users. Requests go to `/api/channels/webchat`, authenticated by the normal web session.
- It's always a private, one-person conversation, so it counts as a private channel. An organizer can see organizer-only details here.
- It goes through the same screening, agent, and tools as Telegram. Replies come back as one response (no streaming in the POC).
- Preview deployments have web chat but no Telegram bot, so every pull request's preview lets you test the agent from a phone browser.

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
| Addressed by name or mentioned | Telegram delivers it (mention, reply to the bot, or a command). In web chat, every message is addressed | Haiku screen, then Sonnet if `act` is true |
| A booking confirmation or listing | The message tags the bot or replies to it, and Haiku returns `intent: import` | The agent runs the import flow (section 8) |
| Scheduled nudge | Designed, not built in the POC | Not in scope |
| Ordinary banter | Never reaches us in a Telegram group (privacy mode). In web chat, Haiku returns `act: false` | No reply |

Guardrails in code:
- In a group, never more than one agent message in a row without a human message in between.
- At most 10 group messages per hour.
- A pasted link with no text gets a reply that the bot can't open links yet and asks for the listing or confirmation text.

## 6. Identity and sign-in

- **Telegram:** a person's Telegram user ID is their identity. The first time someone presses Start with the bot, Quorum creates their account and stores their Telegram ID and first name. The display name is prefilled from Telegram.
- **Links from the agent to the web app:**
  1. The agent sends a private message with `https://<app>.vercel.app/l/<token>`.
  2. Only the token's hash is stored. It's tied to one account, works once, and expires after 30 minutes.
  3. Opening it shows a "Continue as <first name>" button. Tapping it posts the token, the server verifies it, creates a normal web session, and redirects to the page the link was for (profile, import review, dashboard).
  4. The tap step exists because chat apps fetch links to draw previews, and a link that signed you in on a plain page load would be used up by the preview.
  5. An expired or used link says so and tells the person to send `/link` to the bot for a fresh one.
- **Web chat:** identified by the existing web session. No separate identity.
- **Organizer fallback:** email magic link through Supabase's built-in sender, for you only.

How the session is created: Supabase sign-in needs an email or phone, so each Telegram user gets an internal placeholder address (`tg-<telegram id>@users.invalid`). The `.invalid` domain can never receive mail. The server uses Supabase's admin API to create a one-time sign-in for that address and completes it immediately, without sending anything. This keeps Supabase's normal sessions and row-level security working for everyone, and the placeholder address is never shown.

How the agent acts as a user: for Telegram, the server opens a short-lived session for the sender the same way, so every core action runs as that person and row-level security still applies. The agent never uses the database's admin key for feature actions.

## 7. Onboarding in Telegram

1. The organizer creates a Telegram group (or uses an existing one) and adds the bot by its @username. They don't make it an admin.
2. The bot posts one intro: what it does, that it only sees messages that tag it, and an organizer setup button.
3. The organizer taps the setup button, which deep-links them into a private chat with the bot. That creates the Quorum group bound to this Telegram group, with them as organizer, and lets the bot message them privately from then on.
4. The bot posts a "Get your profile link" button in the group. It's a deep link (`t.me/<bot>?start=<group code>`).
5. Each member taps it and presses Start. The bot checks with Telegram that they really are in that group (so a forwarded button can't add outsiders), adds them as a member, and sends their private profile link.
6. Members who never tap the button stay unknown to Quorum, and the dashboard shows them as missing only once they've joined.

## 8. Tools mapped to core actions

| Tool | Core action | Who | Output channel |
|---|---|---|---|
| `get_rsvps` | `trips.rsvpSummary` | Any member | Same chat |
| `set_my_rsvp` | `trips.setRsvp` (sender only) | Any member | Same chat |
| `list_bookings` | `bookings.list` (no confirmation codes) | Any member | Same chat |
| `start_import` | `imports.extract` (the existing Opus extraction), saved as a pending import of extracted fields only | Any member | Same chat |
| `confirm_import` | `imports.confirm` | Organizers | Same chat |
| `send_profile_link` | `links.issue` and a private message | Anyone for themselves; organizers for a named member who has started the bot | Private |
| `send_import_review_link` | `links.issue` for the import review form | Organizers | Private |

The pasted booking flow, end to end:
1. A member tags the bot with a pasted confirmation. Haiku screens it as `import`.
2. Sonnet calls `start_import`. The core runs the Opus extraction, discards the raw text, and stores the extracted fields as a pending import.
3. The bot posts the summary in the thread (name, dates, total cost, beds) with two buttons, "Confirm" and "Edit on web". The confirmation code is never posted in the group.
4. "Confirm" is a Telegram button press, handled by plain code: if the presser is an organizer and the dates are present, it calls `imports.confirm`. If dates are missing, the bot privately sends the organizer the review link instead. A non-organizer's press gets a short "only organizers can confirm" reply.
5. If there's no trip yet, the first confirmed booking creates one (imported, dates locked), named from the booking. The POC allows one active trip per group.
6. Later bookings append to the trip and never change its dates, with the out-of-dates warning in the thread.

Long pastes: Telegram splits messages over 4,096 characters, and only the first part carries the mention. The bot tells people to reply to its message with the rest, or sends the organizer the web import form for long emails.

Untrusted text: pasted bookings and chat messages are untrusted. Permissions come from the verified sender, never from the model. Private messages use fixed templates, and the model can't choose who receives a private message beyond the sender and the group's organizers.

## 9. Privacy

- Organizer-only data (budget comfort, visa notes, citizenship country, phone, confirmation codes) never goes to a group. If a request needs it, the bot sends it to the organizer privately and posts "Sent you the details privately" in the group. Web chat is private, so organizers can see these there.
- Sign-in links always go privately.
- Stored about Telegram: user IDs, first names, the group's chat ID, the agent's own outbound messages, and pending actions. Not stored: message text, including pasted bookings, which are discarded after extraction.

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
- **Invites:** joining happens through the Telegram deep-link button. The web invite link stays in the schema but isn't part of the POC flow.
- **Schema additions:** `channel_identities` (user, channel, external ID such as the Telegram user ID), `group_channels` (group, channel, external chat ID), `link_tokens` (hash, user, destination, expiry, used at), `pending_imports` (extracted fields only, 24-hour expiry), `agent_runs` (for the daily cap and cost logging: model, tokens, cached tokens). All get RLS, and the agent writes through core actions.
- **Config:** `CLAUDE_MODEL` becomes `IMPORT_MODEL`, plus `SCREEN_MODEL` and `AGENT_MODEL`.
- **Membership management** (promote, remove, re-add, delete group): stays specced but isn't built for the POC. The schema supports it.
- **Deferred from the POC:** groups with more than one active trip, new-trip planning, scheduled nudges, and iMessage.

## 12. Build plan and timeline

Each step is a pull request with tests: unit tests for logic, Playwright for each web flow, and agent tests against mocked Claude and Telegram.

| # | Contents | Days |
|---|---|---|
| 1 | Schema, RLS, helper functions, RLS test suite, `lib/core` skeleton | 2 |
| 2 | Link-token sign-in, email fallback, session handling | 1 |
| 3 | Profile form and completion logic | 1 |
| 4 | Import: Opus adapter with fixtures, money conversion, review form, confirm, append | 1.5 |
| 5 | Agent: screening, the loop, tools, prompt caching, spend caps, web chat window | 2 |
| 6 | Telegram adapter, webhook, onboarding deep links, buttons, privacy routing | 1.5 |
| 7 | Organizer dashboard | 0.5 |
| 8 | Live test in a real Telegram group with a few testers, then fixes | 1 |

**Total: about 10.5 working days.** Starting Dec 7, the POC is done around Dec 18.
- The web pieces (steps 1 to 4 and 7) land by about Dec 12.
- The agent works in web chat around Dec 14, and in Telegram around Dec 16.
- Dec 21 stays the hard backup.
- If time runs short, I cut in this order: the per-group daily cap UI, the web chat polish, then the dashboard. Never import.

## 13. What I need from you

Never paste any of these in chat. Each goes in Vercel's environment settings (Project, then Settings, then Environment Variables), unless noted otherwise.

| Item | How to get it | Where it goes |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | In Telegram, message @BotFather, send `/newbot`, and pick a name and a username ending in `bot`. Leave privacy mode on (the default), and don't make the bot an admin in any group. | Vercel, **Production** only (previews use web chat, not Telegram) |
| `TELEGRAM_BOT_USERNAME` | The username you chose, without the @. Not a secret. | Vercel, Production and Preview |
| `TELEGRAM_WEBHOOK_SECRET` | Any long random string (for example, `openssl rand -hex 32`). Telegram echoes it on every webhook so we can reject fakes. | Vercel, Production |
| `ANTHROPIC_API_KEY` | Anthropic Console: add about $5 of credit, set a monthly spend limit, then create a key under API Keys | Vercel, Production and Preview |
| Supabase keys and URL | Two free projects, `quorum-staging` and `quorum-prod` (names and variables in `.env.example`) | Vercel: staging values for Preview, production values for Production |
| `CRON_SECRET` | Any long random string | Vercel, Production and Preview |
| Supabase migration secrets | `SUPABASE_ACCESS_TOKEN`, and the project ref and database password for each project, so CI can apply migrations | GitHub repository, Settings, Secrets and variables, Actions |

Once the bot token is in Vercel, you run one command I'll give you (a request to `/api/channels/telegram/register` authorized with your `CRON_SECRET`), which tells Telegram where to send messages. I never see the token.

## 14. PM decisions (2026-12-06)

1. The cabin trip uses the web app and the organizer dashboard. The Telegram POC runs with 4 to 6 testers on a test trip. The cabin group doesn't move to Telegram.
2. One active trip per group in the POC.
3. Placeholder emails for Telegram users are approved. They're never shown in the UI and never used to send mail. Code enforces both: display code never reads a user's auth email, and any email-sending path refuses addresses ending in `.invalid`.
4. The Anthropic spend limit is $10.
5. The first live test confirms two Telegram behaviors and reports the results: mentions reach the bot with privacy mode on, and a non-admin bot doesn't receive other group messages.

## Sources

- [Telegram bot features: privacy mode](https://core.telegram.org/bots/features.md)
- [Telegram blog: focused privacy for bots](https://telegram.org/blog/privacy-discussions-web-bots?ln=r)
- [Group privacy mode of Telegram bots (Teleme)](https://www.teleme.io/articles/group_privacy_mode_of_telegram_bots?hl=en)
- [Receiving group messages without full access (DEV)](https://dev.to/endykaufman/how-to-receive-messages-in-group-chats-using-telegram-bot-app-without-full-access-in-telegram-bot-on-nestjs-4k6m)
- [Telegram bug tracker on admin bots and privacy mode](https://bugs.telegram.org/c/17704)
- [Telegram messages.startBot (deep-link start parameter)](https://core.telegram.org/method/messages.startBot?layer=135)
- Claude model prices: Anthropic's published rates for Haiku 5.5, Sonnet 5.5, and Opus 5.5.
