# UI review (Reviewer 4, role "ui")

Date: 2026-12-21. Branch: claude/loving-darwin-0qgch0. All screenshots come from the local mirror at http://127.0.0.1:3100 (same code as the preview). I did not load the preview: the signed-out pages render the same there and a UI review didn't need staging traffic.

## Summary

The app is clean, consistent in its basic grammar (one 448 px column, 12 px radius inputs and buttons, zinc grays) and works at phone width on every page. It has no visual identity yet: it is black, white and gray with the system font, and nothing reads as "warm" or "friend group". The problems that matter for Jan 9 are functional, not aesthetic: input focus disappears in dark mode, chat replies land below the fold on a phone, the chat's link button looks like one of your own messages, 14 px inputs make iOS Safari zoom in, and tap targets for chips, RSVP buttons and Sign out are under 44 pt. Styling is spread across one-off class strings (the selected-chip style is copied in 4 places, the outline button in 5), so a theme can't be applied in one place today. A concrete warm direction ("Campfire": paper canvas, pine primary, terracotta accent) with checked contrast values and a token-based component restructure is at the end.

Screenshots: /tmp/claude-0/s/405640441555/scratchpad/qa-ui/shots/ (124 files). Names are `<variant>--<nn>-<page>.png` with variants `phone-light`, `phone-dark` (iPhone 14, 390x664), `desk-light`, `desk-dark` (1280x800). Scripts are in /tmp/claude-0/s/405640441555/scratchpad/qa-ui/.

## Findings

| # | Area | Problem | Evidence | Suggested fix | Severity | Blocks Jan 9 |
|---|------|---------|----------|---------------|----------|--------------|
| 1 | Focus, dark mode | A focused text field loses its border in dark mode. `inputClass` sets `focus:border-zinc-900` and `focus:ring-zinc-900/10` with no dark variant, so the border turns zinc-900 on a zinc-900 field and the ring is 10 percent black on black. The focused field looks borderless, which is less visible than unfocused. | components/ui.tsx line 5. Computed style of the focused import textarea in dark: border lab(8.3) (zinc-900), ring oklab(0.21 / 0.1). Screenshot `focus-dark-input.png`. Every iPhone in dark mode sees this on sign-in, setup confirm, profile and import. | Add `dark:focus:border-zinc-100 dark:focus:ring-white/20`, or better, use a `--ring` token (see direction) with `focus-visible:ring-2 ring-offset-2`. | high | yes |
| 2 | Chat layout | The chat never scrolls to the newest message. After the 6th exchange on iPhone 14, the reply's top edge is at y=664 (the bottom of a 664 px viewport) and the input at y=744, both off-screen. The person has to scroll to see Quorum's answer. On a real phone with the keyboard up it is worse. | app/chat/chat-window.tsx has no scroll logic; measured with chatscroll.js, screenshot `chat-scroll-viewport.png`. | After each new line, `scrollIntoView({block: "end"})` on a sentinel after the list. Longer term, make the page a flex column with the list scrolling and the composer pinned to the bottom with `env(safe-area-inset-bottom)` padding. | high | yes (web chat is the fallback path for the trip) |
| 3 | Chat bubbles | The link attachment ("Check and confirm your setup") is a full-width primary button: black in light mode, white in dark. That is exactly the user's own bubble color, and it sits directly under Quorum's bubble, so it reads as a message the person sent, not a button from Quorum. | `phone-light--43-chat-attachment.png`, `phone-dark--43-chat-attachment.png`. chat-window.tsx lines 58 and 64. | Give the user bubble its own token (accent color, see direction) and render attachments as a card inside Quorum's bubble with a secondary-style link button and an arrow icon. | high | no |
| 4 | iOS zoom | Two inputs use `text-sm` (14 px). iOS Safari zooms the page when an input under 16 px is focused, and doesn't zoom back. The invite CopyField also selects on focus, so tapping it to copy zooms the organizer page. | components/copy-field.tsx line 10 (`${inputClass} text-sm`); app/import/[groupId]/import-flow.tsx line 73 (paste textarea `text-sm`). Not reproducible in Chromium; this is documented Safari behavior and must be checked on a real iPhone. | Keep every input at `text-base` (16 px). For the copy field, show the URL as text in a styled box and keep only the button interactive. | medium | no |
| 5 | Tap targets | Several controls are under Apple's 44 pt guideline: chips 34 px tall, RSVP buttons 38 px, the Sign out link 20 px, the loyalty "Remove" text link about 20 px, the airport chip remove (whole chip, 34 px). | Measured on /profile and /groups/<id> at iPhone 14 (measure.js output: "SFO x: 67x34", "I'm in: 97x38", "Sign out: 54x20"). | Chips `min-h-11 px-4`; RSVP `py-3`; header actions get `py-3 -my-3` or a 44 px hit area. | medium | no |
| 6 | Contrast | `text-zinc-500` is used 19 times for hints, "(needed)", "Not found", status lines and RSVP labels. In dark mode it is 4.1:1 on the page background and 3.67:1 inside zinc-900 cards, below the 4.5:1 AA minimum, mostly at 12 px. | Contrast computed: #71717a on #0a0a0a = 4.1, on #18181b = 3.67. Visible as dim gray text in `phone-dark--11-profile-empty.png`. | Use a `muted` token that is zinc-600 / zinc-400 (light / dark), or the direction's #5B6472 / #A59D93 (5.6:1 and 6.9:1). | medium | no |
| 7 | Contrast | Input and chip borders are too faint to show the field's edge: zinc-300 on white is 1.48:1, zinc-700 on near-black is 1.9:1. WCAG 1.4.11 asks for 3:1 for the boundary of a control. Cards (zinc-200, 1.27:1) are fine as decoration but inputs aren't. | components/ui.tsx line 5, profile-fields.tsx line 70. Empty inputs on /profile read as faint outlines. | Separate tokens: `--border` for decoration and `--border-input` at 3:1 or more (direction: #8A7F73 on white = 3.9:1, #7A7168 on dark surface = 3.5:1). | medium | no |
| 8 | Dark mode | The dark theme isn't declared to the browser. `color-scheme` is `normal` and `<meta name="theme-color">` is fixed at #ffffff. Safari's toolbar stays white over a black page, and native controls (date and time pickers, select menus, scrollbars) render in their light style. | Computed `color-scheme: normal` and meta content "#ffffff" in both schemes (measure.js). app/layout.tsx line 13. | Add `color-scheme: light dark` on :root, and `themeColor: [{media: "(prefers-color-scheme: light)", color: ...}, {media: "(prefers-color-scheme: dark)", color: ...}]` in the viewport export. | medium | no |
| 9 | Selects | Every `<select>` has `appearance-none` but no replacement chevron, so Month, Day, Citizenship and Currency look like text inputs. A person on the setup page may not realize "Choose a country" is tappable. | profile-fields.tsx line 182, profile-form.tsx line 132, import-flow.tsx line 162. `phone-light--41-setup-error.png`, `phone-light--11-profile-empty.png`. | Add a chevron background image (or an inline SVG) with right padding to a shared `Select` component. | medium | yes (citizenship is the one required private field on the confirm page) |
| 10 | Errors | Errors aren't tied to their field. On the setup page, "Pick your citizenship." appears at the bottom near Confirm, while the Citizenship select (far above, inside the card) gets no red border, no `aria-invalid`, no scroll or focus. On sign-in, a wrong code clears the field and the error has no field styling. | `phone-light--41-setup-error.png`, `phone-light--04-signin-code-error.png`. setup-form.tsx line 84. | Field components accept an `error` prop that sets `aria-invalid`, `aria-describedby`, a red border token and inline text; on submit failure, focus the first invalid field. | medium | yes |
| 11 | Import form | "Not found" shows on every field when the person picks "Fill it in by hand" or after a failed read, which is noise when nothing was supposed to be found. At phone width, "Bedrooms Not found" wraps to two lines, so the three number inputs are no longer aligned. | `phone-light--25-import-failed.png` (Beds input sits higher than Bedrooms and Guests). import-flow.tsx lines 81 and 209. | Show "Not found" only after a successful read, and as a small dot or "Check this" tag under the input, not beside the label. Align grid items to `end`. | low | no |
| 12 | Hierarchy | Most pages stack several full-width buttons with equal weight. The organizer group page has 5 outlined full-width buttons; the home page has two black primary buttons ("Chat with Quorum" and "Create group") on one screen. Nothing says what to do next. | `phone-light--22-group-trip-organizer.png`, `phone-light--20-home-groups.png`, `phone-light--10-home-empty.png`. | One primary action per screen. Turn secondary destinations (Chat, Profile, Dashboard, Add booking) into a list of rows with chevrons or a compact action row. | low | no |
| 13 | Typography | The font is the system stack (`ui-sans-serif, system-ui, ...`), which is SF Pro on iPhone and fine, but the scale is improvised. Page titles are `text-2xl` in 16 places and `text-xl` on chat; section titles are `text-lg font-semibold` in some cards and `font-medium` (16 px) in others ("Start a group", "Organizer", "People", "Bookings"). Helper text alternates between 12 px and 14 px. | app/page.tsx line 60, groups/[id]/page.tsx lines 69 and 144, dashboard lines 68 and 82, chat-window.tsx line 51. | Define 5 named text styles (display, title, heading, body, caption) as utilities and use only those. | low | no |
| 14 | Spacing | Vertical rhythm depends on the parent: buttons are 24 px apart on pages (Page `gap-6`) and 12 px apart inside forms (`gap-3`). Every profile field reserves an empty 16 px status line, which adds visible dead space between fields (about 40 px gaps between chip groups on /profile and /setup). | `phone-light--05-text-token.png` vs `phone-light--04-signin-code-error.png`; profile-fields.tsx line 14 (`h-4` status span on every field). | A 4 px based scale with named stack gaps (form fields 20 px, buttons 12 px, sections 32 px). Render the status line only when there is a status, or overlay it on the label row. | low | no |
| 15 | States | No hover state on any button, chip, card or link except Sign out; group cards on home have no hover or pressed feedback. RSVP buttons submit a server action with no pending state, so a tap gives no feedback until the page reloads. Loading fallbacks are a bare "Loading..." line, and home's fallback is blank. | `grep hover: app components` finds 1 match. groups/[id]/page.tsx lines 77 to 95. app/page.tsx line 12. | Add hover and `active:` styles to the shared components; `useFormStatus` on RSVP; simple skeleton blocks for the Suspense fallbacks. | low | no |
| 16 | 404 and errors | Unknown pages show Next's default 404 (no header, no app styling, no way home). There is no `error.tsx`, so a server error shows Next's default error screen. | `phone-light--08-404.png`. No `app/not-found.tsx` or `app/error.tsx`. | Add both, using Page, Header and a "Go home" button. | low | no |
| 17 | Copy and tone in states | The expired-link page shows its explanation in red error text ("Sign-in links work once and only for 30 minutes.") and tells people to "Send /link to the bot", which is jargon for friends. The home page says "Quorum" twice (header and H1). The sign-in code step keeps the email step's intro line above "We sent a 6-digit code". | `phone-light--06-link-expired.png`, `phone-light--01-home-signedout.png`, `phone-light--03-signin-code.png`. | Neutral muted text for explanations, red only for errors; "Text Quorum 'link' for a new one" (wording to confirm with the PM); a short tagline as the H1 instead of repeating the name. | low | no |
| 18 | Dark mode color | The amber "finish your profile" banner and notices use amber-950 (#451a03), a muddy brown block that dominates the dark group page. | `phone-dark--42-group-member-incomplete.png`, `phone-dark--11-profile-empty.png`. | Use a tinted surface with a colored left border or icon instead of a full saturated fill (direction: warning surface #3A2215 with #FDBA8C text, 8.9:1). | low | no |
| 19 | Desktop | Desktop is the phone column centered at 448 px with nothing else. That's acceptable for M0, but the organizer dashboard for 24 people becomes a very long single column of rows on a 1280 px screen, and the chat sits in a narrow strip. | `desk-light--23-dashboard.png`, `desk-light--30-chat-filled.png`. | Allow `max-w-2xl` for the dashboard and a two-column people table at `md:`; keep forms at `max-w-md`. | low | no |
| 20 | Code consistency | The theme lives in 48 `dark:` class pairs and many copies of the same strings. The selected chip style (`border-zinc-900 bg-zinc-900 text-white dark:...`) is copied in 4 places (Chip, RSVP buttons, import Type chips, chat bubble); the small outline button in 5 (CopyField, Airports Add, Loyalty Add, Cards Add, plus secondaryButtonClass); the bookings list item (`rounded-xl bg-zinc-50 p-3`) in 3; the page-intro paragraph in 3. globals.css defines only `--background` and `--foreground`. chat-window.tsx builds its button with `buttonClass.replace("w-full", "")`. | components/ui.tsx, components/profile-fields.tsx lines 70 and 158, app/groups/[id]/page.tsx line 86, app/import/[groupId]/import-flow.tsx line 123, app/chat/chat-window.tsx line 12. | Restructure as in "Implementation notes": tokens in globals.css, a small component set with variants, no raw zinc or amber classes in app/. | medium | no |

## Not tested

- Real iPhone Safari (zoom on 14 px inputs, keyboard covering the chat composer, safe areas, native picker styling in dark mode). Only Chromium with the iPhone 14 profile was available here.
- Signed-in pages on the preview (needs a code sent to an inbox I can't read). Signed-in screenshots come from the local mirror, which runs the same code.
- The real model's message lengths in chat bubbles. The mirror uses the scripted mock, so long multi-paragraph replies were only simulated.
- Screen reader passes (VoiceOver). I only checked labels and roles in code where they related to visual states.
- /setup/<groupId> after an expired session and the 30-minute link page in the "Continue as" state (needs a link token; skipped as it uses the same Page and button styles as the screens covered).

## Proposed direction: "Campfire"

Goal: warm and trustworthy, like a well-made paper trip folder. Warm neutrals instead of pure gray, one calm green for actions (trust, outdoors, "go"), one terracotta accent used sparingly for warmth and for things that are yours. All pairs below were checked against WCAG with a contrast script.

### Palette

Light

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `canvas` | #FBF7F2 | page background (warm paper) | |
| `surface` | #FFFFFF | cards, inputs | |
| `surface-sunken` | #F1EAE1 | agent bubble, list items inside cards | ink on it 12.2:1 |
| `ink` | #1F2A37 | body text, headings | 13.6:1 on canvas, 14.5:1 on white |
| `muted` | #5B6472 | hints, meta, captions | 5.6:1 on canvas, 5.0:1 on sunken |
| `border` | #E7DED3 | card and divider lines (decorative) | |
| `border-input` | #8A7F73 | input, select, chip outlines | 3.9:1 on white, 3.7:1 on canvas |
| `primary` | #245E5A (pine) | primary buttons, focus ring, selected chips | white text 7.4:1 |
| `primary-soft` | #E3EFEC | selected chip fill | pine text 6.3:1 |
| `accent` | #B3471D (terracotta) | your chat bubble, logo mark, small highlights | white text 5.5:1, as text on canvas 5.1:1 |
| `success` | #2F6F4F | "Profile done", saved | 5.6:1 on canvas |
| `warning-surface` / `warning-ink` | #FDF1E7 / #9A3412 | notices | 6.6:1 |
| `danger` | #B42318 | errors, invalid borders | 6.2:1 on canvas |

Dark

| Token | Hex | Contrast |
|---|---|---|
| `canvas` | #161412 | |
| `surface` | #201D1A | |
| `surface-sunken` | #2A2622 | ink 13.1:1 |
| `ink` | #F4EFE8 | 16.1:1 on canvas, 14.7:1 on surface |
| `muted` | #A59D93 | 6.9:1 on canvas, 6.3:1 on surface |
| `border` | #3B3632 | decorative |
| `border-input` | #7A7168 | 3.5:1 on surface |
| `primary` | #6FB5AE, text on it #10201E | 7.1:1 |
| `primary-soft` | #1E3532, pine text #6FB5AE | 5.5:1 |
| `accent` | #E07A4F, text on it #161412 | 6.2:1 |
| `success` | #7FC8A0 | 9.3:1 |
| `warning-surface` / `warning-ink` | #3A2215 / #FDBA8C | 8.9:1 |
| `danger` | #F59E8B | 8.9:1 |

`theme-color`: #FBF7F2 light, #161412 dark.

### Type

- Keep the system stack for body and UI (SF Pro on every iPhone, free, no loading cost). Add one warmer display face for page titles only, such as Fraunces or Bricolage Grotesque through `next/font/google` (self-hosted at build, free, no external request at runtime). If the PM prefers zero new assets, use the system stack with `font-weight: 650` for titles.
- Scale (size / line height / weight): display 28/34/650 (page titles), title 20/28/600 (card titles), heading 16/24/600 (field groups, small section heads), body 16/24/400, caption 13/18/400 in `muted`. Never below 13 px; inputs always 16 px.
- Line length: body copy at most 34em (about 65 characters). The 448 px column already does this on desktop.

### Shape and spacing

- Spacing scale on 4 px: 4, 8, 12, 16, 20, 24, 32, 48. Named gaps: inside a field 6, between fields 20, between buttons 12, between sections 32, page padding 20 (phone) / 24 (desktop).
- Radius: `--radius-sm` 10 px (chips' inner items, small buttons), `--radius-md` 14 px (inputs, buttons), `--radius-lg` 20 px (cards), `--radius-full` for chips and avatars.
- Elevation: cards get `surface` plus `border` and a soft shadow `0 1px 2px rgb(31 42 55 / 0.06), 0 4px 12px rgb(31 42 55 / 0.04)`. No shadow in dark mode, rely on the surface step.

### Components

- Button primary: `primary` fill, white text, 48 px min height, radius-md, weight 600. Hover: 8 percent darker (#1D4D4A). Active: scale 0.98. Focus-visible: 2 px ring in `primary` with 2 px offset in `canvas`. Disabled: `surface-sunken` fill, `muted` text, no opacity trick. Pending: label change plus a small spinner.
- Button secondary: `surface` fill, 1 px `border-input`, `ink` text. Ghost: no border, `primary` text, for low-weight actions like "Start over" and "Sign out" (44 px hit area).
- Input / select / textarea: `surface`, 1 px `border-input`, radius-md, 48 px tall, 16 px text, placeholder in `muted`. Focus: border `primary` plus 3 px ring `primary` at 25 percent. Invalid: border `danger`, message below in `danger` with an icon. Select gets a chevron.
- Chip: full radius, 44 px min height, 16 px horizontal padding. Off: `surface` with `border-input`. On: `primary-soft` fill, `primary` border and text, plus a check icon so state isn't color-only.
- Card: `surface`, `border`, radius-lg, 20 px padding, optional header row (title left, meta right).
- Notice / status: `warning-surface` (or success / danger variants) with a 4 px left bar and an icon; one component replaces the three hand-written amber blocks.
- Status line (autosave): rendered only when not idle; caption style; "Saved" in `success` with a check.
- Copy field: a sunken box showing the link as text (truncate middle), and a secondary button "Copy" that turns into "Copied" with a check.
- Chat: list scrolls, composer pinned at the bottom on `canvas` with a top border. Your bubble: `accent` fill, white text, radius 20 px with the bottom-right corner 6 px. Quorum bubble: `surface-sunken`, `ink`, bottom-left corner 6 px, with a small round "Q" avatar (initial from APP_NAME) on the first bubble of a run. Attachments render inside Quorum's bubble as a white card with the label and an arrow; never as a primary button. Typing indicator: three animated dots in a Quorum bubble. Max bubble width 80 percent.
- RSVP: a three-way segmented control (one rounded container, the selected segment in `primary`), with pending feedback.
- Dashboard stats: count in title style, label in caption, colored dot per state (In = success, Maybe = accent, Can't go = muted, No answer = warning).

## Implementation notes

1. Tokens in one place. In app/globals.css, define CSS variables for every token above on `:root` and under `@media (prefers-color-scheme: dark)`, set `color-scheme: light dark`, and expose them through Tailwind v4's `@theme inline` (`--color-canvas: var(--canvas)`, `--color-primary: var(--primary)`, `--radius-md: 14px`, and so on). After that, classes read `bg-canvas text-ink border-border-input rounded-md`, and dark mode needs no `dark:` classes at all. Changing the theme means editing only this file.
2. A small component set in `components/ui/`: `Button` (variants primary, secondary, ghost, and sizes md and sm, with `fullWidth`), `ButtonLink`, `Input`, `Textarea`, `Select`, `Field` (label, hint, error, status; it wires `id`, `aria-describedby` and `aria-invalid`), `Chip` and `ChipGroup`, `SegmentedControl`, `Card` (with `CardHeader`), `Notice` (tone info, warning, success, danger), `StatusLine`, `CopyField`, `ListItem`, `Stat`, `Page` (width prop: `form` or `wide`), `PageHeader` (eyebrow link, title, intro). Keep exporting `buttonClass` and similar strings only through a `cva`-style variants helper (a 20 line local function is enough; no new dependency is needed).
3. Remove one-offs. Replace the 4 copies of the selected-chip string, the 5 small outline buttons, the 3 booking list items, the 3 amber notices and the chat `buttonClass.replace` with the components above. Add a lint check (a simple grep in CI or an ESLint `no-restricted-syntax` on class strings) that fails on `zinc-`, `amber-`, `red-` or `emerald-` inside app/, so new screens use tokens.
4. Merge the import page's private `Field` into the shared `Field`, and make profile-fields.tsx compose shared `Field` plus `Input` instead of building its own label and hint markup.
5. Chat: restructure chat-window.tsx into `MessageList`, `MessageBubble`, `Attachment` and `Composer`. Auto-scroll on new lines, pin the composer, add `pb-[env(safe-area-inset-bottom)]`, and add `viewport-fit=cover` to the viewport export.
6. Layout: put `themeColor` per scheme in app/layout.tsx, add app/not-found.tsx and app/error.tsx on the shared Page, and replace "Loading..." fallbacks with skeletons built from `Card`.
7. Order of work if time is short before Jan 9: findings 1, 2, 9 and 10 first (small, high value, on the friend's path), then the token file and Button, Input and Chip components, which pick up findings 5 to 8 for free. The full visual restyle can follow after the cabin trip.

## Notes

- While I was auditing, untracked files appeared in the working tree that I did not create: `app/design/` (design-gallery.tsx, page.tsx) and `e2e/design.spec.ts`. They are not in the running mirror build, and I did not review or touch them.
- Seed data I created on the local mirror: users `qa-ui-*@example.com`, groups "Cabin crew 2027" and "Empty crew", one Otter Lodge booking, and one profile draft for the friend user. No requests were sent to the preview.
- The RSVP list and dashboard show friends without names as "Someone, Someone". That is a data or copy question for another reviewer, but it hurts the look of the organizer screens the most.
