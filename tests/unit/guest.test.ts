import { describe, expect, it } from "vitest";
import { GUEST_LIMIT_TEXT, handleGuestMessage, maskContacts, renderGuestContext, SIGN_IN_ATTACHMENT } from "@/lib/agent/guest";
import type { ModelClient, ModelRequest, ModelResponse } from "@/lib/agent/model";
import { extractPrompt } from "@/lib/agent/prompts";
import { APP_NAME, GUEST_LAUNCH_DATE, guestModeOn } from "@/lib/config";
import { configProblems } from "@/lib/config-check";
import { openContacts, sealContacts, withContact } from "@/lib/guest/contacts";
import { addPeople, describeDraft, draftHasContent, draftTripName, hasContactDetails, looksLikeContact, mergeDraft, removePerson } from "@/lib/guest/draft";
import type { GuestSpendLog } from "@/lib/guest/spend";
import { clientIp, hashIp } from "@/lib/net/ip";
import { readFileSync } from "node:fs";

const SECRET = "x".repeat(40);
const SESSION = "6f1c4a52-1d1e-4c2a-9b3e-0d4c6f8a9b10";

function scripted(turns: (Partial<ModelResponse> & { content: ModelResponse["content"] })[]) {
  const seen: ModelRequest[] = [];
  const model: ModelClient = async (req) => {
    seen.push(structuredClone(req));
    const t = turns.shift()!;
    return { stopReason: t.content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", model: "claude-haiku-5-5", usage: { input: 100, cachedInput: 0, output: 20 }, ...t };
  };
  return { model, seen };
}
function memorySpend(): GuestSpendLog & { rows: unknown[] } {
  const rows: unknown[] = [];
  return { rows, budgetUsed: async () => false, record: async (r) => void rows.push(r) };
}

describe("guest mode switch", () => {
  it("is on in Preview and locally, and in production only from the launch date", () => {
    expect(guestModeOn({ VERCEL_ENV: "preview" }, new Date("2027-01-10T12:00:00Z"))).toBe(true);
    expect(guestModeOn({}, new Date("2027-01-10T12:00:00Z"))).toBe(true);
    expect(guestModeOn({ VERCEL_ENV: "production" }, new Date("2027-01-31T23:59:00Z"))).toBe(false);
    expect(guestModeOn({ VERCEL_ENV: "production" }, new Date(`${GUEST_LAUNCH_DATE}T00:00:00Z`))).toBe(true);
    expect(guestModeOn({ VERCEL_ENV: "preview", GUEST_MODE: "off" })).toBe(false);
  });
});

describe("guest draft", () => {
  it("merges updates, keeps earlier fields, and puts dates in order", () => {
    const d = mergeDraft(mergeDraft({}, { destination: "Paris" }), { start_date: "2027-01-18", end_date: "2027-01-15", group_size: 4 });
    expect(d).toEqual({ destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18", group_size: 4 });
    expect(draftTripName(d)).toBe("Paris trip");
    expect(draftHasContent({})).toBe(false);
    expect(describeDraft(d)).toContain("dates: 2027-01-15 to 2027-01-18");
  });

  it("adds people by name, keeps the number flag, and removes by name", () => {
    let d = addPeople({}, [{ name: "Aayush", has_number: true }, { name: "Priya", has_number: false }]);
    d = addPeople(d, [{ name: "aayush", has_number: false }]);
    expect(d.people).toEqual([{ name: "Aayush", has_number: true }, { name: "Priya", has_number: false }]);
    expect(removePerson(d, "priya").draft.people).toEqual([{ name: "Aayush", has_number: true }]);
  });

  it("spots phone numbers and emails in free text, but not dates or budgets", () => {
    expect(looksLikeContact("call 408 555 0123")).toBe(true);
    expect(looksLikeContact("+1 (408) 555-0123")).toBe(true);
    expect(looksLikeContact("sam@example.com")).toBe(true);
    expect(looksLikeContact("2027-01-15 to 2027-01-18")).toBe(false);
    expect(looksLikeContact("$1,500 each")).toBe(false);
    expect(hasContactDetails({ start_date: "2027-01-15", vibe: "chill" })).toBe(false);
    expect(hasContactDetails({ must_dos: ["text 408 555 0123"] })).toBe(true);
  });
});

describe("guest contacts cookie", () => {
  it("round-trips, and refuses tampering, another secret, or another session", () => {
    const sealed = sealContacts(withContact({ session: SESSION, people: [] }, "Aayush", "+14085550123"), SECRET);
    expect(sealed).not.toContain("4085550123");
    expect(openContacts(sealed, SECRET, SESSION)?.people).toEqual([{ name: "Aayush", phone: "+14085550123" }]);
    expect(openContacts(sealed, "y".repeat(40), SESSION)).toBeNull();
    expect(openContacts(sealed, SECRET, "00000000-0000-4000-8000-000000000000")).toBeNull();
    // Change the last two characters to something they aren't (a fixed "AA" matched by chance about 1 run in 4,000).
    const tampered = sealed.slice(0, -2) + (sealed.endsWith("AA") ? "BB" : "AA");
    expect(openContacts(tampered, SECRET, SESSION)).toBeNull();
    expect(openContacts(undefined, SECRET, SESSION)).toBeNull();
  });
});

describe("guest planner turn", () => {
  const turn = { sessionId: SESSION, draft: {}, contacts: { session: SESSION, people: [] }, lastAgentMessage: null, repliesLeft: 19 };

  it("pulls every fact out of one messy message, keeps the number out of the draft, and never echoes it", async () => {
    const { model, seen } = scripted([
      {
        content: [
          { type: "tool_use", id: "t1", name: "update_draft", input: { destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18" } },
          { type: "tool_use", id: "t2", name: "add_people", input: { people: [{ name: "Aayush", phone: "408 555 0123" }] } },
        ],
      },
      // Even if the model slipped and wrote the number, the reply masks it.
      { content: [{ type: "text", text: "Paris, Jan 15 to 18, with Aayush (408 555 0123). Where is everyone flying from?" }] },
    ]);
    const spend = memorySpend();
    const r = await handleGuestMessage(turn, "paris jan 15-18 with aayush 408 555 0123", { model, spend, weather: null, today: "2026-12-22" });
    expect(r.text).toBe("Paris, Jan 15 to 18, with Aayush ([number hidden]). Where is everyone flying from?");
    expect(r.draft).toEqual({ destination: "Paris", start_date: "2027-01-15", end_date: "2027-01-18", people: [{ name: "Aayush", has_number: true }] });
    expect(JSON.stringify(r.draft)).not.toMatch(/555/);
    expect(r.contacts.people).toEqual([{ name: "Aayush", phone: "+14085550123" }]);
    // The tool result the model sees never carries the number either.
    expect(JSON.stringify(seen[1].messages.at(-1))).not.toMatch(/555/);
    expect(spend.rows).toHaveLength(2);
    expect(JSON.stringify(seen[0].messages[0])).toContain("mode: guest_planning");
  });

  it("refuses a number smuggled into a draft field, and offers sign-in for anything that needs an account", async () => {
    const { model, seen } = scripted([
      { content: [{ type: "tool_use", id: "t1", name: "update_draft", input: { vibe: "call me at 408 555 0123" } }, { type: "tool_use", id: "t2", name: "sign_in_to_continue", input: {} }] },
      { content: [{ type: "text", text: "Sign in to invite them." }] },
    ]);
    const r = await handleGuestMessage(turn, "invite my friends", { model, spend: memorySpend(), weather: null });
    const results = seen[1].messages.at(-1)!.content;
    expect(results[0]).toMatchObject({ is_error: true });
    expect(r.draft).toEqual({});
    expect(r.attachments).toEqual([SIGN_IN_ATTACHMENT]);
    // Guest honesty (PM, Dec 22): the reply always says nothing is sent before sign-in.
    expect(r.text).toBe("Sign in to invite them. Nothing is sent to anyone until you sign in. Signing in is free, and your plan comes with you.");
    // No tool a guest has can contact anyone or reach a trip.
    expect(seen[0].tools.map((t) => t.name).sort()).toEqual(["add_people", "compare_listings", "flight_links", "get_weather", "points_advice", "remove_person", "sign_in_to_continue", "stay_links", "update_draft"]);
  });

  it("answers a booking request with prefilled searches from the draft, and lays out pasted listings", async () => {
    const { model } = scripted([
      { content: [{ type: "tool_use", id: "t1", name: "stay_links", input: {} }] },
      { content: [{ type: "text", text: "Here are searches for your dates." }] },
      { content: [{ type: "tool_use", id: "t2", name: "compare_listings", input: { urls: ["https://www.airbnb.com/rooms/111?adults=6", "https://www.vrbo.com/222ha", "https://evil.example/x"] } }] },
      { content: [{ type: "text", text: "Side by side below." }] },
    ]);
    const draft = { destination: "Lisbon", start_date: "2027-03-12", end_date: "2027-03-19", group_size: 6 };
    const r = await handleGuestMessage({ ...turn, draft }, "book us an airbnb", { model, spend: memorySpend(), weather: null });
    expect(r.text.startsWith("I can't book places myself")).toBe(true);
    expect(r.attachments.map((a) => (a.kind === "link" ? a.href : a.kind))).toEqual([
      "https://www.airbnb.com/s/Lisbon/homes?checkin=2027-03-12&checkout=2027-03-19&adults=6",
      "https://www.vrbo.com/search?destination=Lisbon&startDate=2027-03-12&endDate=2027-03-19&adults=6",
    ]);
    const r2 = await handleGuestMessage({ ...turn, draft: r.draft }, "compare these", { model, spend: memorySpend(), weather: null });
    expect(r2.draft.listings).toEqual([{ site: "airbnb", ref: "111" }, { site: "vrbo", ref: "222ha" }]);
    expect(r2.attachments[0]).toMatchObject({ kind: "compare", title: "2 places to compare" });
    expect(r2.text).toBe("Side by side below.");
  });

  it("masks emails and long numbers but leaves dates and prices alone", () => {
    expect(maskContacts("Email sam@example.com or call +1 408-555-0123.")).toBe("Email [email hidden] or call [number hidden].");
    expect(maskContacts("Jan 15 to 18, about $1,200 each, 2027-01-15")).toBe("Jan 15 to 18, about $1,200 each, 2027-01-15");
  });

  it("shows the draft and replies left in the context block", () => {
    const ctx = renderGuestContext({ ...turn, draft: { destination: "Lisbon" }, repliesLeft: 3 }, "2026-12-22");
    expect(ctx).toContain("destination: Lisbon");
    expect(ctx).toContain("replies left in this session: 3");
  });

  it("has a guest prompt in the prompt file and the PM's limit wording", () => {
    const prompt = extractPrompt(readFileSync("docs/agent/system-prompt.md", "utf8"), "Guest prompt");
    expect(prompt).toContain(`You are ${APP_NAME}`);
    expect(prompt).toMatch(/Never write a phone number or email in a reply/);
    expect(GUEST_LIMIT_TEXT).toBe("Sign in to keep planning. It's free.");
  });
});

describe("IP hashing and the salt", () => {
  it("hashes the IP with the salt and reads the first forwarded address", () => {
    expect(hashIp("1.2.3.4", "a")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp("1.2.3.4", "a")).not.toBe(hashIp("1.2.3.4", "b"));
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("flags a missing or short salt in production", () => {
    const base = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", CRON_SECRET: "c", VERCEL_ENV: "production" };
    expect(configProblems(base).join("\n")).toMatch(/WAITLIST_HASH_SALT missing/);
    expect(configProblems({ ...base, WAITLIST_HASH_SALT: "short" }).join("\n")).toMatch(/at least 32/);
  });
});

describe("past dates", () => {
  it("move ahead a year when both are already past, and stay otherwise", async () => {
    const { rollPastDates } = await import("@/lib/agent/guest");
    expect(rollPastDates({ start_date: "2026-03-14", end_date: "2026-03-18" }, "2026-12-22")).toEqual({ start_date: "2027-03-14", end_date: "2027-03-18" });
    expect(rollPastDates({ start_date: "2027-03-14", end_date: "2027-03-18" }, "2026-12-22")).toEqual({ start_date: "2027-03-14", end_date: "2027-03-18" });
    expect(rollPastDates({ start_date: "2026-12-20", end_date: "2026-12-27" }, "2026-12-22")).toEqual({ start_date: "2026-12-20", end_date: "2026-12-27" });
    expect(rollPastDates({ destination: "Paris" } as { start_date?: string }, "2026-12-22")).toEqual({ destination: "Paris" });
  });
});

describe("a guest asking to contact anyone (PM, Dec 22)", () => {
  const turn = { sessionId: SESSION, draft: {}, contacts: { session: SESSION, people: [] }, lastAgentMessage: null, repliesLeft: 19 };
  it("is recognized, and ordinary trip talk isn't", async () => {
    const { asksToContact } = await import("@/lib/agent/guest");
    for (const yes of ["text the girls and tell them the dates", "can you text everyone the plan?", "invite my friends", "email the group", "send the plan to everyone", "tell them it's Nashville"]) {
      expect(asksToContact(yes), yes).toBe(true);
    }
    for (const no of ["tell me about kauai with friends", "add my friend maya", "beach trip for 12 people in june", "what's the place called", "flying with friends from SFO"]) {
      expect(asksToContact(no), no).toBe(false);
    }
  });

  it("always gets the sign-in link, nothing-sent and free lines, even when the model forgets them", async () => {
    const { model } = scripted([{ content: [{ type: "text", text: "Love that plan for Nashville." }] }]);
    const r = await handleGuestMessage(turn, "text the girls and tell them the dates", { model, spend: memorySpend(), weather: null });
    expect(r.attachments).toEqual([SIGN_IN_ATTACHMENT]);
    expect(r.text).toBe("Love that plan for Nashville. Nothing is sent to anyone until you sign in. Signing in is free, and your plan comes with you.");
  });

  it("doesn't repeat what the model already said, or add anything to other messages", async () => {
    const { model } = scripted([
      { content: [{ type: "tool_use", id: "t1", name: "sign_in_to_continue", input: {} }] },
      { content: [{ type: "text", text: "Nothing is sent until you sign in, and it's free." }] },
      { content: [{ type: "text", text: "Where to?" }] },
    ]);
    const r = await handleGuestMessage(turn, "invite everyone", { model, spend: memorySpend(), weather: null });
    expect(r.text).toBe("Nothing is sent until you sign in, and it's free.");
    expect(r.attachments).toEqual([SIGN_IN_ATTACHMENT]);
    const r2 = await handleGuestMessage(turn, "hi", { model, spend: memorySpend(), weather: null });
    expect(r2).toMatchObject({ text: "Where to?", attachments: [] });
  });
});
