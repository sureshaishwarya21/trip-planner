import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, ok, type TestUser } from "./helpers";
import { sendblueInbound, VCARD } from "../fixtures/sendblue";
import type { Block, ModelClient, ModelRequest } from "@/lib/agent/model";
import type { SpendLog } from "@/lib/agent/spend";
import type { Actor } from "@/lib/core/actor";
import { addInvitees, confirmInvitees } from "@/lib/core/invitees";
import { startTrip } from "@/lib/core/trips";
import { handleIncoming, type InboundDeps } from "@/lib/messaging/inbound";
import { issuePhoneCode } from "@/lib/auth/phone-codes";
import { guardOptOuts, isOptedOut } from "@/lib/providers/channels";
import { recordingFetch } from "@/lib/providers/channels/fake";
import { parseSendblue, sendblueChannel } from "@/lib/providers/channels/imessage-sendblue";

const actor = (u: TestUser): Actor => ({ userId: u.id, db: u.client });
const phone = () => `+1415${String(Math.floor(1_000_000 + Math.random() * 8_999_999))}`;
const spend: SpendLog = { capReached: async () => null, record: async () => {}, capHit: async () => {} };

/** A scripted model that records every request; each turn is tool calls or a final text. */
function scripted(turns: (Array<{ name: string; input: unknown }> | string)[]) {
  const seen: ModelRequest[] = [];
  let i = 0;
  const model: ModelClient = async (req) => {
    seen.push(structuredClone(req));
    const t = turns[i++] ?? "ok";
    const usage = { input: 1, cachedInput: 0, output: 1 };
    if (typeof t === "string") return { content: [{ type: "text", text: t }], stopReason: "end_turn", model: "fake", usage };
    const content: Block[] = t.map((c, n) => ({ type: "tool_use", id: `c${i}_${n}`, name: c.name, input: c.input }));
    return { content, stopReason: "tool_use", model: "fake", usage };
  };
  return { model, seen };
}

function setup(turns: Parameters<typeof scripted>[0] = []) {
  const fetch = recordingFetch({ "https://cdn.test/card.vcf": { type: "text/vcard", body: VCARD } });
  const channel = guardOptOuts(
    sendblueChannel({ apiKeyId: "k", apiSecret: "s", fromNumber: "+15550000000", webhookSecret: "w", secretHeader: "sb-signing-secret", baseUrl: "https://sb.test", fetch }),
    isOptedOut,
  );
  const { model, seen } = scripted(turns);
  const deps: InboundDeps = { channel, run: { model, spend, tailor: null, systemPrompt: "test", today: "2026-12-21" } };
  const send = (from: string, text: string, extra: Partial<Parameters<typeof sendblueInbound>[0]> = {}) =>
    handleIncoming(parseSendblue(sendblueInbound({ from, text, ...extra }))!, deps);
  const texts = (to: string) => fetch.sent.filter((s) => s.body.number === to).map((s) => String(s.body.content));
  return { fetch, seen, send, texts };
}

afterEach(() => {
  delete process.env.MESSAGING_GROUP_MODE;
});

describe("a new number texting Quorum", () => {
  it("gets an account keyed on the number and a reply in the same thread", async () => {
    const from = phone();
    const { send, texts, seen } = setup([[{ name: "start_trip", input: { name: "Ski trip" } }], "Started Ski trip. Who's coming?"]);
    expect(await send(from, "help me plan a ski trip")).toBe("replied");
    expect(texts(from)).toEqual(["Started Ski trip. Who's coming?"]);
    expect(JSON.stringify(seen[0].messages[0])).toContain("channel: iMessage");

    const identity = ok(await admin.from("channel_identities").select("user_id").eq("channel", "imessage").eq("external_id", from).single());
    const { data: user } = await admin.auth.admin.getUserById(identity.user_id);
    expect(user.user?.email).toBe(`im-${from.slice(1)}@users.invalid`);
    // The trip was created as that person, through row-level security.
    const groups = ok(await admin.from("group_members").select("role, groups(name)").eq("user_id", identity.user_id));
    expect(groups).toEqual([{ role: "organizer", groups: { name: "Ski trip" } }]);
    // Only the agent's own message is kept.
    const { data: who } = await admin.from("channel_identities").select("user_id").eq("external_id", from).single();
    const thread = ok(await admin.from("agent_threads").select("*").eq("channel", "imessage").eq("user_id", who!.user_id).single());
    expect(JSON.stringify(thread)).not.toContain("help me plan");
  });

  it("skips a redelivered message and a stale one", async () => {
    const from = phone();
    const { send, texts } = setup(["hi", "hi again"]);
    expect(await send(from, "hello", { id: "dup-" + from })).toBe("replied");
    expect(await send(from, "hello", { id: "dup-" + from })).toBe("duplicate");
    expect(await send(from, "old", { sentAt: new Date(Date.now() - 60 * 60_000) })).toBe("stale");
    expect(texts(from)).toHaveLength(1);
  });

  it("passes only a contact card's name and number to the agent", async () => {
    const from = phone();
    const { send, seen } = setup(["Got Max."]);
    await send(from, "", { mediaUrl: "https://cdn.test/card.vcf" });
    const sent = JSON.stringify(seen[0].messages[0]);
    expect(sent).toContain("[Shared contact: Max Rivera, +14155550142]");
    expect(sent).not.toMatch(/example\.com|Main St|1990/);
  });

  it("DASHBOARD sends an organizer their dashboard link", async () => {
    const from = phone();
    const { send, texts } = setup([[{ name: "start_trip", input: { name: "Lake trip" } }], "Started."]);
    await send(from, "plan a lake trip");
    expect(await send(from, "Dashboard please")).toBe("dashboard");
    expect(texts(from).at(-1)).toMatch(/just for you[\s\S]*\/l\/[A-Za-z0-9_-]+$/);
    const row = ok(await admin.from("link_tokens").select("destination").order("created_at", { ascending: false }).limit(1).single());
    expect(row.destination).toMatch(/^\/dashboard\//);
  });

  it("sends a single-use sign-in link when someone texts LINK, with no model call", async () => {
    const from = phone();
    const { send, texts, seen } = setup();
    expect(await send(from, "link")).toBe("link");
    expect(seen).toHaveLength(0);
    expect(texts(from)[0]).toMatch(/\/l\/[A-Za-z0-9_-]+$/);
  });
});

describe("friends from the invite list", () => {
  let org: TestUser;
  let groupId: string;
  let code: string;
  const friendPhone = phone();
  const stranger = phone();

  beforeAll(async () => {
    org = await createUser("imorg");
    ({ groupId } = await startTrip(actor(org), { name: "Cabin weekend", startDate: "2027-01-29", endDate: "2027-01-31" }));
    await addInvitees(actor(org), groupId, [{ name: "Sam", phone: friendPhone }]);
    await confirmInvitees(actor(org), groupId);
    code = ok(await admin.from("group_invites").select("token").eq("group_id", groupId).single()).token;
  });

  it("doesn't join from the list alone: without the group's code it only points them to the link", async () => {
    const { send, texts, seen } = setup(["should never run"]);
    expect(await send(friendPhone, "hi")).toBe("invite_pending");
    expect(texts(friendPhone)[0]).toContain("tap the link in your group chat");
    expect(seen).toHaveLength(0);
    const { data: identity } = await admin.from("channel_identities").select("user_id").eq("external_id", friendPhone).single();
    expect(ok(await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", identity!.user_id))).toEqual([]);
  });

  it("joins the group on their first text and starts their private setup", async () => {
    const { send, texts } = setup([[{ name: "save_setup_answers", input: { display_name: "Sam" } }], "What airport do you fly from?"]);
    await send(friendPhone, `Hi Quorum, set me up. Code ${code} I'm Sam`);
    const reply = texts(friendPhone)[0];
    expect(reply.startsWith("Hi Sam! I'm Quorum, helping with Cabin weekend.")).toBe(true);
    expect(reply).toContain("never go in texts");
    const { data: identity } = await admin.from("channel_identities").select("user_id").eq("external_id", friendPhone).single();
    const member = ok(await admin.from("group_members").select("role").eq("group_id", groupId).eq("user_id", identity!.user_id).single());
    expect(member.role).toBe("member");
    expect(ok(await admin.from("invitees").select("joined_user_id").eq("phone", friendPhone).single()).joined_user_id).toBe(identity!.user_id);
  });

  it("sends the optional profile page as a single-use sign-in link when asked", async () => {
    const { send, texts } = setup([[{ name: "send_setup_link", input: {} }], "Here's your private page."]);
    await send(friendPhone, "where do I add my budget?");
    const [reply] = texts(friendPhone);
    const token = reply.match(/\/l\/([A-Za-z0-9_-]+)$/)?.[1];
    expect(token).toBeTruthy();
    const row = ok(await admin.from("link_tokens").select("destination").order("created_at", { ascending: false }).limit(1).single());
    expect(row.destination).toBe(`/setup/${groupId}`);
  });

  it("never sends the group code to the model", async () => {
    const { send, seen } = setup(["Got it."]);
    await send(friendPhone, `Code ${code} what's next?`);
    expect(JSON.stringify(seen)).not.toContain(code);
  });

  it("a code from a number that isn't on that trip's list adds nobody", async () => {
    const outsider = phone();
    const { send, texts, seen } = setup(["should never run"]);
    expect(await send(outsider, `Hi Quorum, set me up. Code ${code}`)).toBe("not_listed");
    expect(texts(outsider)[0]).toContain("isn't on that trip's list");
    expect(seen).toHaveLength(0);
  });

  it("doesn't add a number that isn't on the list", async () => {
    const { send } = setup(["Hi!"]);
    await send(stranger, "set me up for the cabin trip");
    const { data: identity } = await admin.from("channel_identities").select("user_id").eq("external_id", stranger).single();
    expect(ok(await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", identity!.user_id))).toEqual([]);
  });

  it("STOP sends one confirmation, keeps them on the trip, and blocks every later send (PM decision D4)", async () => {
    const { send, texts, seen } = setup(["should never run"]);
    expect(await send(friendPhone, "STOP")).toBe("opted_out");
    expect(texts(friendPhone)).toHaveLength(1);
    expect(texts(friendPhone)[0]).toContain("won't text you again");
    expect(texts(friendPhone)[0]).toContain("still on the trip");
    const { data: identity } = await admin.from("channel_identities").select("user_id").eq("external_id", friendPhone).single();
    expect(ok(await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", identity!.user_id))).toEqual([{ user_id: identity!.user_id }]);

    expect(await send(friendPhone, "hello?")).toBe("ignored");
    expect(seen).toHaveLength(0);
    expect(texts(friendPhone)).toHaveLength(1);

    expect(await send(friendPhone, "START")).toBe("opted_in");
    expect(await isOptedOut(friendPhone)).toBe(false);
  });

  it("DASHBOARD is for organizers only, with no model call", async () => {
    const { send, texts, seen } = setup(["should never run"]);
    expect(await send(friendPhone, "dashboard")).toBe("dashboard");
    expect(texts(friendPhone)[0]).toContain("just for organizers");
    expect(seen).toHaveLength(0);
  });

  it("LEAVE asks first; anything but YES keeps them on; YES takes them off the trip (D4)", async () => {
    const { send, texts, seen } = setup(["Sure, what's up?"]);
    const { data: identity } = await admin.from("channel_identities").select("user_id").eq("external_id", friendPhone).single();
    const onTrip = async () => (ok(await admin.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", identity!.user_id))).length === 1;

    expect(await send(friendPhone, "LEAVE")).toBe("leave_asked");
    expect(texts(friendPhone)[0]).toMatch(/^Leave Cabin weekend\?.*Reply YES/);
    expect(await send(friendPhone, "actually wait")).toBe("replied");
    expect(await onTrip()).toBe(true);
    expect(seen).toHaveLength(1);

    expect(await send(friendPhone, "leave")).toBe("leave_asked");
    expect(await send(friendPhone, "YES")).toBe("left");
    expect(texts(friendPhone).at(-1)).toContain("you've left the trip");
    expect(await onTrip()).toBe(false);
  });
});

describe("group chats", () => {
  it("drops everything in 1:1 mode, and unnamed messages in group mode, with no model call", async () => {
    const from = phone();
    const { send, seen, fetch } = setup(["should never run"]);
    expect(await send(from, "Quorum who's in?", { groupId: "g_test" })).toBe("dropped");
    process.env.MESSAGING_GROUP_MODE = "group";
    expect(await send(from, "see you friday", { groupId: "g_test" })).toBe("dropped");
    expect(await send(from, "Quorum who's in?", { groupId: "g_test" })).toBe("group_later");
    expect(seen).toHaveLength(0);
    expect(fetch.sent).toHaveLength(0);
    // A group message never creates an account.
    expect(ok(await admin.from("channel_identities").select("user_id").eq("external_id", from))).toEqual([]);
  });
});

describe("Continue on your phone (approved safeguard, Dec 22)", () => {
  it("links a phone with no account, once; the same phone again is fine; any other phone is refused", async () => {
    const web = await createUser("webonly");
    const mine = phone();
    const { send, texts, seen } = setup(["should never run"]);

    const code = await issuePhoneCode(web.id, null);
    expect(await send(mine, `Hi Quorum, continuing from the web. Code ${code}`)).toBe("phone_linked");
    expect(texts(mine)[0]).toContain("You're all connected");
    expect(ok(await admin.from("channel_identities").select("user_id").eq("external_id", mine).single()).user_id).toBe(web.id);
    // Works once.
    expect(await send(mine, `Code ${code}`)).toBe("phone_code_refused");
    expect(texts(mine).at(-1)).toContain("expired or was already used");

    // The phone already on the account: fine.
    expect(await send(mine, `Code ${await issuePhoneCode(web.id, null)}`)).toBe("phone_linked");

    // A phone that belongs to someone else: refused, and the code stays unused.
    const other = phone();
    await send(other, "hello");
    const fresh = await issuePhoneCode(web.id, null);
    expect(await send(other, `Code ${fresh}`)).toBe("phone_code_refused");
    expect(texts(other).at(-1)).toContain("belongs to someone else");
    expect(ok(await admin.from("channel_identities").select("user_id").eq("external_id", other).single()).user_id).not.toBe(web.id);

    // A new phone for an account that already texts from another number: refused.
    const third = phone();
    expect(await send(third, `Code ${fresh}`)).toBe("phone_code_refused");
    expect(texts(third).at(-1)).toContain("another number");
    expect(ok(await admin.from("channel_identities").select("user_id").eq("external_id", third))).toEqual([]);
    expect(seen.length).toBeLessThanOrEqual(1);
  });

  it("an expired code does nothing", async () => {
    const web = await createUser("webexp");
    const code = await issuePhoneCode(web.id, null);
    await admin.from("phone_link_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("user_id", web.id);
    const p = phone();
    const { send } = setup();
    expect(await send(p, `Code ${code}`)).toBe("phone_code_refused");
    expect(ok(await admin.from("channel_identities").select("user_id").eq("external_id", p))).toEqual([]);
  });

  it("clients can't read the codes table", async () => {
    const u = await createUser("codereader");
    await issuePhoneCode(u.id, null);
    expect((await u.client.from("phone_link_codes").select("*")).error).not.toBeNull();
  });
});
