import { describe, expect, it } from "vitest";
import { parseSendblue, safeEqual, sendblueChannel } from "@/lib/providers/channels/imessage-sendblue";
import { recordingFetch } from "@/lib/providers/channels/fake";
import { guardOptOuts } from "@/lib/providers/channels";
import { contactsFromVcard, describeContacts, isLinkRequest, isStart, isStop, mentionsApp, toTexts } from "@/lib/messaging/text";
import { sendblueInbound, VCARD } from "../fixtures/sendblue";

const config = (fetch = recordingFetch()) => ({
  apiKeyId: "kid",
  apiSecret: "ksecret",
  fromNumber: "+15550000000",
  webhookSecret: "hook-secret",
  secretHeader: "sb-signing-secret",
  baseUrl: "https://sb.test",
  fetch,
});

describe("Sendblue webhook parsing", () => {
  it("reads a 1:1 message and a group message", () => {
    const one = parseSendblue(sendblueInbound({ from: "+14155550100", text: "hi", id: "m1" }))!;
    expect(one).toMatchObject({ senderId: "+14155550100", chatId: "+14155550100", isGroup: false, text: "hi", messageId: "m1", mediaUrl: null });
    const group = parseSendblue(sendblueInbound({ from: "+14155550100", text: "Quorum who's in?", groupId: "g_1" }))!;
    expect(group).toMatchObject({ chatId: "g_1", isGroup: true });
  });

  it("ignores Quorum's own sends, status updates, and junk", () => {
    expect(parseSendblue(sendblueInbound({ from: "+14155550100", text: "x", outbound: true }))).toBeNull();
    expect(parseSendblue({ ...sendblueInbound({ from: "+14155550100", text: "x" }), status: "DELIVERED" })).toBeNull();
    expect(parseSendblue(null)).toBeNull();
    expect(parseSendblue({ is_outbound: false, status: "RECEIVED" })).toBeNull();
  });
});

describe("Sendblue adapter", () => {
  it("accepts only the configured webhook secret", () => {
    const ch = sendblueChannel(config());
    expect(ch.verify(new Headers({ "sb-signing-secret": "hook-secret" }))).toBe(true);
    expect(ch.verify(new Headers({ "sb-signing-secret": "hook-secreT" }))).toBe(false);
    expect(ch.verify(new Headers())).toBe(false);
    expect(sendblueChannel({ ...config(), webhookSecret: "" }).verify(new Headers({ "sb-signing-secret": "" }))).toBe(false);
    expect(safeEqual("a", "ab")).toBe(false);
  });

  it("sends 1:1 and group messages from Quorum's number with the API keys", async () => {
    const fetch = recordingFetch();
    const ch = sendblueChannel(config(fetch));
    await ch.sendPrivate("+14155550100", "hello");
    await ch.sendToChat("g_1", "Sam is all set.");
    expect(fetch.sent).toEqual([
      { url: "https://sb.test/api/send-message", body: { number: "+14155550100", from_number: "+15550000000", content: "hello" } },
      { url: "https://sb.test/api/send-group-message", body: { group_id: "g_1", from_number: "+15550000000", content: "Sam is all set." } },
    ]);
  });

  it("fetches only https contact cards", async () => {
    const fetch = recordingFetch({ "https://cdn.test/c.vcf": { type: "text/vcard", body: VCARD }, "https://cdn.test/p.jpg": { type: "image/jpeg", body: "x" } });
    const ch = sendblueChannel(config(fetch));
    expect(await ch.fetchText("https://cdn.test/c.vcf")).toContain("Max Rivera");
    expect(await ch.fetchText("https://cdn.test/p.jpg")).toBeNull();
    expect(await ch.fetchText("http://cdn.test/c.vcf")).toBeNull();
  });

  it("never sends privately to an opted-out number", async () => {
    const fetch = recordingFetch();
    const ch = guardOptOuts(sendblueChannel(config(fetch)), async (p) => p === "+14155550199");
    await ch.sendPrivate("+14155550199", "hi");
    await ch.sendPrivate("+14155550100", "hi");
    expect(fetch.sent.map((s) => s.body.number)).toEqual(["+14155550100"]);
  });
});

describe("message text rules", () => {
  it("treats the opt-out keywords as STOP, however they're typed, but not sentences about stopping", () => {
    for (const t of ["STOP", "stop", " Stop. ", "UNSUBSCRIBE", "stopall", "STOP please", "please stop", "Stop 🛑", "cancel", "quit", "End", "opt out", "OPT-OUT", "revoke", "ＳＴＯＰ", "S T O P", '"STOP"', "stop now"])
      expect(isStop(t), t).toBe(true);
    for (const t of ["stop asking", "don't stop", "stop asking me about budget", "can we stop at a brewery", "weekend"]) expect(isStop(t), t).toBe(false);
    expect(isStart("START")).toBe(true);
    expect(isStart("Resume")).toBe(true);
  });

  it("recognizes a request for a new sign-in link", () => {
    for (const t of ["Link", "LINK", "/link", "link please", "new link", "send me a link"]) expect(isLinkRequest(t), t).toBe(true);
    for (const t of ["send me the link to the cabin listing", "linked", "the airbnb link"]) expect(isLinkRequest(t), t).toBe(false);
  });

  it("drops group messages that don't name the app as a word", () => {
    expect(mentionsApp("Quorum, who's in?")).toBe(true);
    expect(mentionsApp("hey @quorum")).toBe(true);
    expect(mentionsApp("we have a quorum!")).toBe(true);
    expect(mentionsApp("quorums are cool")).toBe(false);
    expect(mentionsApp("see you friday")).toBe(false);
  });

  it("keeps only names and numbers from a contact card", () => {
    const contacts = contactsFromVcard(VCARD);
    expect(contacts).toEqual([{ name: "Max Rivera", phones: ["+14155550142"] }]);
    const line = describeContacts(contacts);
    expect(line).toBe("[Shared contact: Max Rivera, +14155550142]");
    expect(line).not.toMatch(/example\.com|Main St|1990/);
  });

  it("puts links on their own line and copy text in its own message", () => {
    expect(toTexts("Here you go.", [{ kind: "link", label: "Setup", href: "https://x/l/abc" }, { kind: "copy", label: "Intro", text: "Intro text" }])).toEqual([
      "Here you go.\n\nhttps://x/l/abc",
      "Intro text",
    ]);
  });
});

describe("LEAVE and DASHBOARD keywords", () => {
  it("match only the bare command", async () => {
    const { isLeave, isDashboardRequest, isYes } = await import("@/lib/messaging/text");
    for (const t of ["LEAVE", "leave trip", "Leave the trip", "please leave"]) expect(isLeave(t)).toBe(true);
    for (const t of ["I might leave early", "leave at 5", "leaving friday"]) expect(isLeave(t)).toBe(false);
    for (const t of ["DASHBOARD", "dashboard link", "send me the dashboard", "Dash"]) expect(isDashboardRequest(t)).toBe(true);
    expect(isDashboardRequest("is the dashboard updated?")).toBe(false);
    expect(isYes("Yes!")).toBe(true);
    expect(isYes("yes but later")).toBe(false);
  });
});

describe("phone handoff codes", () => {
  it("are 8 unambiguous characters, found anywhere in the text", async () => {
    const { findPhoneCode, newPhoneCode } = await import("@/lib/auth/phone-codes");
    const c = newPhoneCode();
    expect(c).toMatch(/^PH-[A-HJ-KM-NP-Z2-9]{8}$/);
    expect(findPhoneCode(`Hi, continuing from the web. Code ${c.toLowerCase()}`)).toBe(c);
    expect(findPhoneCode("PH-0OIL1234")).toBeNull();
    expect(findPhoneCode("no code here")).toBeNull();
  });
});
