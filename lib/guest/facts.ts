import type { GuestDraft } from "@/lib/guest/draft";

/**
 * A backstop for the guest draft (PR E, eval must-pass "spring-break-15"):
 * after the model's turn, fills group size, season and "dates flexible"
 * from plain patterns in the guest's message when the model saved none of
 * them. Only those three structured facts; never the message itself, and
 * never a field the draft already has.
 */
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/;

export function factsFromText(text: string): Pick<GuestDraft, "group_size" | "season" | "dates_fixed"> {
  const t = text.toLowerCase().replace(/\$\s?\d[\d,.]*k?/g, " ");
  const out: Pick<GuestDraft, "group_size" | "season" | "dates_fixed"> = {};
  const size =
    /\b(\d{1,3})\s+(?:of us|people|persons?|friends|guys|girls|adults|travell?ers|ppl|folks)\b/.exec(t) ??
    /\b(?:with|for|group of|party of|crew of)\s+(\d{1,3})\b(?!\s*(?:days?|nights?|weeks?|hours?|%|am|pm|th|st|nd|rd|-|\/))/.exec(t);
  if (size) {
    const n = Number(size[1]);
    if (n >= 2 && n <= 200) out.group_size = n;
  }
  if (/\bspring break\b/.test(t)) out.season = "spring break";
  else {
    const m = MONTH_RE.exec(t.replace(/\bmay i\b|\bmay be\b/g, ""));
    // "may" alone is too often a verb; only count it with "in may" or a day number.
    const may = /\b(?:in|early|late|mid)\s+may\b|\bmay\s+\d/.test(t);
    if (m && m[1] !== "may") out.season = MONTHS.find((x) => x.startsWith(m[1].slice(0, 3)))!.replace(/^./, (c) => c.toUpperCase());
    else if (may) out.season = "May";
    else {
      const s = /\b(spring|summer|fall|autumn|winter)\b/.exec(t);
      if (s) out.season = s[1] === "autumn" ? "fall" : s[1];
    }
  }
  if (/\b(dates?\s+(?:are\s+)?flexible|flexible\s+(?:on\s+)?dates?|flexible|any\s+weekend|dates?\s+(?:are\s+)?open)\b/.test(t)) out.dates_fixed = false;
  return out;
}

/** The draft with any of the three facts it lacks filled from the message. */
export function backfillDraft(draft: GuestDraft, text: string): GuestDraft {
  const f = factsFromText(text);
  const next = { ...draft };
  if (f.group_size && !draft.group_size) next.group_size = f.group_size;
  if (f.season && !draft.season && !draft.start_date) next.season = f.season;
  if (f.dates_fixed === false && draft.dates_fixed === undefined) next.dates_fixed = false;
  return next;
}
