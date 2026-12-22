import { describe, expect, it } from "vitest";
import { admin, anonClient, createUser, ok } from "./helpers";

// The test database isn't reset between runs, so every number and IP hash here is random.
const n7 = () => String(Math.floor(2_000_000 + Math.random() * 7_999_999));
const phone = () => `+1415${n7()}`;
const ipHash = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function add(p: string) {
  const { error } = await admin.rpc("waitlist_add", { p_phone: p, p_consent_text: "Text me when it's ready.", p_consent_version: "test" });
  expect(error).toBeNull();
}

describe("waitlist", () => {
  it("is invisible and unwritable to signed-out visitors and signed-in users", async () => {
    const p = phone();
    await add(p);
    const user = await createUser("wl-outsider");
    for (const client of [anonClient(), user.client]) {
      // No table access at all (no grants), so reads error rather than come back empty.
      expect((await client.from("waitlist_signups").select("*")).error).not.toBeNull();
      expect((await client.from("waitlist_attempts").select("*")).error).not.toBeNull();
      expect((await client.from("waitlist_signups").insert({ phone_e164: phone(), consent_text: "x", consent_version: "x" })).error).not.toBeNull();
      expect((await client.from("waitlist_signups").update({ consent_text: "changed" }).eq("phone_e164", p)).error).not.toBeNull();
      expect((await client.from("waitlist_signups").delete().eq("phone_e164", p)).error).not.toBeNull();
      // Nor can they call the functions.
      expect((await client.rpc("waitlist_add", { p_phone: phone(), p_consent_text: "x", p_consent_version: "x" })).error).not.toBeNull();
      expect((await client.rpc("waitlist_check_rate", { p_ip_hash: ipHash() })).error).not.toBeNull();
      expect((await client.rpc("waitlist_purge")).error).not.toBeNull();
      expect((await client.rpc("waitlist_delete", { p_phone: p })).error).not.toBeNull();
    }
    const row = ok(await admin.from("waitlist_signups").select("consent_text, source").eq("phone_e164", p).single());
    expect(row).toEqual({ consent_text: "Text me when it's ready.", source: "landing_preview" });
  });

  it("treats a duplicate as a no-op that still succeeds, and keeps the first consent record", async () => {
    const p = phone();
    await add(p);
    const first = ok(await admin.from("waitlist_signups").select("consented_at").eq("phone_e164", p).single());
    const { error } = await admin.rpc("waitlist_add", { p_phone: p, p_consent_text: "Other wording", p_consent_version: "v2" });
    expect(error).toBeNull();
    const rows = ok(await admin.from("waitlist_signups").select("consented_at, consent_text").eq("phone_e164", p));
    expect(rows).toEqual([{ consented_at: first.consented_at, consent_text: "Text me when it's ready." }]);
  });

  it("refuses numbers that aren't US E.164", async () => {
    for (const bad of ["+442079460958", "2125550123", "+1212555012"]) {
      expect((await admin.rpc("waitlist_add", { p_phone: bad, p_consent_text: "x", p_consent_version: "x" })).error).not.toBeNull();
    }
  });

  it("allows 5 attempts an hour per IP hash, then refuses, and keeps only hashes", async () => {
    const h = ipHash();
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++) results.push(ok(await admin.rpc("waitlist_check_rate", { p_ip_hash: h, p_max: 5 })) as boolean);
    expect(results).toEqual([true, true, true, true, true, false]);
    // Another IP isn't affected.
    expect(ok(await admin.rpc("waitlist_check_rate", { p_ip_hash: ipHash(), p_max: 5 }))).toBe(true);
    // Attempts from over an hour ago don't count. (The service role can insert attempts but not edit them.)
    const earlier = ipHash();
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();
    expect((await admin.from("waitlist_attempts").insert(Array.from({ length: 6 }, () => ({ ip_hash: earlier, attempted_at: twoHoursAgo })))).error).toBeNull();
    expect(ok(await admin.rpc("waitlist_check_rate", { p_ip_hash: earlier, p_max: 5 }))).toBe(true);
    expect((await admin.from("waitlist_attempts").update({ ip_hash: ipHash() }).eq("ip_hash", h)).error).not.toBeNull();
    expect((await admin.from("waitlist_attempts").insert({ ip_hash: "203.0.113.9" })).error).not.toBeNull();
  });

  it("purges attempts after 24 hours, signups after 12 months, and launch-texted people who didn't reply in 30 days", async () => {
    const [old, recent, texted, replied, textedRecently] = [phone(), phone(), phone(), phone(), phone()];
    for (const p of [old, recent, texted, replied, textedRecently]) await add(p);
    const day = 86_400_000;
    const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
    await admin.from("waitlist_signups").update({ created_at: ago(370) }).eq("phone_e164", old);
    await admin.from("waitlist_signups").update({ launch_texted_at: ago(31) }).eq("phone_e164", texted);
    await admin.from("waitlist_signups").update({ launch_texted_at: ago(31), launch_replied_at: ago(29) }).eq("phone_e164", replied);
    await admin.from("waitlist_signups").update({ launch_texted_at: ago(10) }).eq("phone_e164", textedRecently);
    const h = ipHash();
    expect((await admin.from("waitlist_attempts").insert({ ip_hash: h, attempted_at: ago(2) })).error).toBeNull();

    expect(ok(await admin.rpc("waitlist_purge"))).toBeGreaterThanOrEqual(2);
    const left = ok(await admin.from("waitlist_signups").select("phone_e164").in("phone_e164", [old, recent, texted, replied, textedRecently])).map((r) => r.phone_e164);
    expect(left.sort()).toEqual([recent, replied, textedRecently].sort());
    expect(ok(await admin.from("waitlist_attempts").select("id").eq("ip_hash", h))).toHaveLength(0);
  });

  it("deletes a number by hand in any US format", async () => {
    const p = phone();
    await add(p);
    const spaced = `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}`;
    expect(ok(await admin.rpc("waitlist_delete", { p_phone: spaced }))).toBe(1);
    expect(await admin.rpc("waitlist_delete", { p_phone: spaced })).toMatchObject({ data: 0 });
    expect((await admin.rpc("waitlist_delete", { p_phone: "+44 20 7946 0958" })).error?.message).toMatch(/US number/);
  });
});
