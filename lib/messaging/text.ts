import type { Attachment } from "@/lib/agent/tools";
import { APP_NAME } from "@/lib/config";
import { normalizePhone } from "@/lib/phone";

// The carrier-standard opt-out keywords, plus the ones people actually type.
const STOP_WORDS = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "optout", "opt out", "revoke", "stop please", "please stop"]);
const START_WORDS = new Set(["start", "unstop", "resume"]);
/** Lowercase, width-folded, emoji and punctuation removed, spaces squeezed. */
const bare = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** An opt-out keyword alone, maybe with "please" or "now". "Stop asking me about budget" is not an opt-out. */
export const isStop = (text: string) => {
  const b = bare(text);
  return STOP_WORDS.has(b) || b.replace(/ /g, "") === "stop" || /^(please )?stop( now| please| thanks| thank you)?$/.test(b);
};
export const isStart = (text: string) => START_WORDS.has(bare(text));
/** LINK, or a short request for one ("link please", "/link", "new link"). */
export const isLinkRequest = (text: string) => /^(new |send (me )?(a )?)?link( please| pls)?$/.test(bare(text));

/** LEAVE alone (or "leave trip"): leave the trip, after a YES. */
export const isLeave = (text: string) => /^(please )?leave( the)?( trip| group)?( please)?$/.test(bare(text));
/** DASHBOARD alone: organizers get their dashboard link again. */
export const isDashboardRequest = (text: string) => /^(open |send (me )?(the |my )?)?dash(board)?( link)?( please| pls)?$/.test(bare(text));
export const isYes = (text: string) => /^(yes|y|yep|yeah|confirm|leave)$/.test(bare(text));

/** Group messages are dropped unread unless they name the app as a word. */
export function mentionsApp(text: string, name = APP_NAME): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/** Keeps only names and phone numbers from a vCard; everything else on the card is dropped. */
export function contactsFromVcard(vcard: string): { name: string; phones: string[] }[] {
  const unfolded = vcard.replace(/\r?\n[ \t]/g, "");
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  return cards
    .map((card) => {
      const lines = card.split(/\r?\n/);
      const value = (l: string) => l.slice(l.indexOf(":") + 1).trim();
      const fn = lines.find((l) => /^FN[;:]/i.test(l));
      const n = lines.find((l) => /^N[;:]/i.test(l));
      let name = fn ? value(fn) : "";
      if (!name && n) {
        const [last, first] = value(n).split(";");
        name = [first, last].filter(Boolean).join(" ");
      }
      const phones = lines
        .filter((l) => /^(item\d+\.)?TEL[;:]/i.test(l))
        .map((l) => normalizePhone(value(l).replace(/^tel:/i, "")))
        .filter((p): p is string => !!p);
      return { name: name.replace(/\\([,;\\])/g, "$1").slice(0, 120), phones: [...new Set(phones)] };
    })
    .filter((c) => c.name && c.phones.length);
}

/** Contact cards reach the agent as plain lines it can pass to add_invitees. */
export function describeContacts(contacts: { name: string; phones: string[] }[]): string {
  return contacts.map((c) => `[Shared contact: ${c.name}, ${c.phones.join(", ")}]`).join("\n");
}

/**
 * Turns an agent reply into iMessage texts: links go on their own line (iMessage
 * makes https links tappable), and copy-ready text goes in its own message so it
 * can be forwarded as is.
 */
export function toTexts(reply: string, attachments: Attachment[]): string[] {
  const links = attachments.filter((a) => a.kind === "link").map((a) => a.href);
  const copies = attachments.filter((a) => a.kind === "copy").map((a) => a.text);
  const saved = attachments.filter((a) => a.kind === "saved").map((a) => a.text);
  const compares = attachments.flatMap((a) =>
    a.kind === "compare" ? [[a.title, ...a.items.map((i) => `${i.label} (${i.site}): ${i.href}`), ...(a.voteHref ? [`Vote: ${a.voteHref}`] : [])].join("\n")] : [],
  );
  const first = [[reply, ...saved].filter(Boolean).join("\n"), ...compares, ...links].filter(Boolean).join("\n\n");
  return [first, ...copies].filter(Boolean);
}
