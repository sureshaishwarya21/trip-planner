# Consent model for invite texts and Nudge

Status: rules approved Dec 22 (48 hours, one Nudge per person, quiet hours 9 am to 8 pm in each recipient's local time). The PM rewrote both texts on Dec 22 (below, with YES / MAYBE / NO as the reply words everywhere); the rendered cabin-trip versions are awaiting final approval. Nothing here is switched on. Invite texts and Nudge stay behind the Wave 5 flag, off by default, until the PM approves this write-up and flips the flag.

## What exists today

- The app name comes from `APP_NAME`; every message below uses it, never a hard-coded name.
- The bot only replies. It never starts a 1:1 thread. A person reaches it by texting first (from the organizer's intro, a QR trip code, or the join link).
- Every send checks the `messaging_opt_outs` table. STOP, UNSUBSCRIBE, CANCEL, END and QUIT add the phone to that table; START removes it. A send to a phone on the list is refused in the channel adapter, not just skipped by the caller.
- Group messages that don't name the bot are dropped before any model call and never stored.
- `MESSAGING_GROUP_MODE` (default `direct`) decides whether the bot may post in a group chat at all.

## What the flag would allow

Two kinds of message the bot can't send today:

1. **One intro text per invitee.** After the organizer confirms the invite list, the bot may send each listed person a single first message.
2. **At most one Nudge per person per trip.** A short reminder to someone on the list who hasn't replied to the intro or finished setup.

Nothing else changes. Reminders, votes and everything in the existing reply flow keep working the way they do now.

## Rules

1. **Only people the organizer listed.** The intro goes only to phone numbers the organizer entered or confirmed on the trip's invite list. The bot never texts a number it found anywhere else: not from a group chat's member list, a pasted booking, a contact card, or another trip.
2. **The organizer confirms the send.** The organizer sees the exact intro text and the list of names before anything goes out, and taps one button to send. The bot never sends intros on its own schedule.
3. **One intro, clearly from someone they know.** The intro names the organizer and the trip, says what the bot is, and says how to stop. Template (PM, Dec 22), built by `consentIntro` in `lib/agent/templates.ts`:

   > Hi {first_name}, it's {APP_NAME}. {organizer} added you to the {trip_name} ({dates}) and asked me to help plan it. Reply YES if you're in and I'll ask a few quick questions right here. Reply STOP and I won't text you again.

   {first_name} and {organizer} are first names. {dates} leaves off the year when the trip is in the year the text is sent. A trip name that already starts with "the" isn't doubled. With no dates yet, the parenthesis is left out; with no first name, it starts "Hi, it's".

   It contains no link that asks for a sign-in and no request for private details. Budget, visas, citizenship and accessibility stay on the web page only.
4. **Silence means stop, after one nudge.** If the person doesn't reply, the bot may send one Nudge, no sooner than 48 hours after the intro and only between 9 am and 8 pm in the recipient's local time. Local time comes from the time zone on their profile; if they haven't set one, from their phone number's area code (US and Canada); if neither tells us, from the organizer's time zone. A send that would fall outside those hours waits for the next 9 am. Draft:

   Template (PM, Dec 22), built by `consentNudge`:

   > Hi {first_name}, {organizer}'s {trip_name} is {dates}. Reply YES if you're in, MAYBE, or NO if you can't make it. Reply STOP and I won't text you again.

   With no dates yet, it says "is coming up".

   After that, nothing more unless the person writes back. The organizer can see who got a Nudge and can't send a second one.
5. **STOP always wins.** STOP (and the other opt-out words) works at any point, in any thread, and blocks every future send to that phone for every trip and group, including intros from a different organizer. It's checked again at send time, so a STOP that lands between the organizer's tap and the send still blocks it. The reply to STOP is one confirmation and then silence. Only the person can undo it, by texting START.
6. **Caps that the code enforces, not the caller.** The send path refuses a second intro or a second Nudge for the same person and trip, and refuses any send to a number not on the confirmed list. These are database checks with a test for each, so a bug in a screen or the agent can't get around them.
7. **What we keep.** For each listed person: phone number (already stored for invites), when the intro and Nudge were sent, and whether they replied. No message bodies from them are stored beyond what the existing flow already keeps (structured answers only).
8. **Who sees what.** The organizer sees "intro sent", "nudged", "replied" or "opted out" per person. Opted out shows as "not reachable by text" so the reason stays private. Nothing about an invitee goes into the group chat.

## Creating the group chat

The Wave 5 item "the bot creates the group chat" would sit behind the same flag and follow the same rules: only listed people who have replied to the intro (so they've consented to texts from the bot), never anyone on the STOP list, and the organizer confirms the member list first. Sendblue's current line doesn't support creating chats; this waits for the provider approval in Wave 5, item 2.

## Testing before the flag flips

- Unit and DB tests for each rule above: unlisted numbers refused, second intro refused, second Nudge refused, quiet hours respected in the recipient's time zone (profile, then area code, then organizer), STOP between confirm and send blocks it, START needed to undo.
- An end-to-end test against the recording fake: the organizer confirms, the fake records exactly one intro per listed person, a STOP reply blocks the Nudge.
- A dry run on the real line with the PM's own phone and one volunteer before anyone else gets a text.

## Decisions for the PM

Decided Dec 22: 48 hours before the one Nudge, at most one per person, quiet hours 9 am to 8 pm in each recipient's local time (profile time zone, else area code). Still open:

1. Approve the rendered cabin-trip versions of the two templates. The intro applies the quiet hours too, since it's also a first text.
2. Whether the organizer can turn Nudge off for their trip entirely (proposed: yes, on by default once the flag is on).
