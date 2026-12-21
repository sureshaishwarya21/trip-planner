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
  it("treats only a bare STOP as an opt-out", () => {
    for (const t of ["STOP", "stop", " Stop. ", "UNSUBSCRIBE", "stopall"]) expect(isStop(t)).toBe(true);
    for (const t of ["stop asking", "please stop", "don't stop"]) expect(isStop(t)).toBe(false);
    expect(isStart("START")).toBe(true);
    expect(isLinkRequest("Link")).toBe(true);
    expect(isLinkRequest("send me the link")).toBe(false);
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
