import { describe, expect, it } from "vitest";
import { splitwiseMode } from "@/lib/providers/splitwise";
import { expenseForm, splitwiseLive } from "@/lib/providers/splitwise/splitwise";
import { applyCovers } from "@/lib/ledger/balances";

describe("Splitwise adapter", () => {
  it("is off without settings, fake only outside production, live with both keys", () => {
    expect(splitwiseMode({})).toBe("off");
    expect(splitwiseMode({ SPLITWISE_FAKE: "1" })).toBe("fake");
    expect(splitwiseMode({ SPLITWISE_FAKE: "1", VERCEL_ENV: "production" })).toBe("off");
    expect(splitwiseMode({ SPLITWISE_CLIENT_ID: "a", SPLITWISE_CLIENT_SECRET: "b" })).toBe("live");
  });

  it("flattens an expense into Splitwise's form fields with decimal shares", () => {
    expect(expenseForm({ groupId: 7, description: "Cabin", costMinor: 90001, currency: "USD", users: [{ splitwiseUserId: 1, paidMinor: 90001, owedMinor: 30001 }, { splitwiseUserId: 2, paidMinor: 0, owedMinor: 60000 }] })).toEqual({
      cost: "900.01",
      description: "Cabin",
      currency_code: "USD",
      group_id: "7",
      users__0__user_id: "1",
      users__0__paid_share: "900.01",
      users__0__owed_share: "300.01",
      users__1__user_id: "2",
      users__1__paid_share: "0.00",
      users__1__owed_share: "600.00",
    });
    expect(expenseForm({ groupId: 1, description: "Pay", costMinor: 500, currency: "JPY", users: [], payment: true })).toMatchObject({ cost: "500", payment: "true" });
  });

  it("sends the bearer token, posts the form, and surfaces Splitwise's errors", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let reply: unknown = { expenses: [{ id: 55 }], errors: {} };
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json(reply);
    }) as unknown as typeof fetch;
    const sw = splitwiseLive("cid", "secret", f);
    expect(sw.authUrl({ state: "s1", redirectUri: "https://x/cb" })).toBe("https://secure.splitwise.com/oauth/authorize?response_type=code&client_id=cid&redirect_uri=https%3A%2F%2Fx%2Fcb&state=s1");
    expect(await sw.createExpense("tok", { groupId: 1, description: "x", costMinor: 100, currency: "USD", users: [] })).toEqual({ id: 55 });
    expect(calls[0].url).toBe("https://secure.splitwise.com/api/v3.0/create_expense");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(String(calls[0].init.body)).toContain("cost=1.00");
    reply = { expenses: [], errors: { base: ["You are not a member of this group"] } };
    await expect(sw.createExpense("tok", { groupId: 1, description: "x", costMinor: 100, currency: "USD", users: [] })).rejects.toThrow(/not a member/);
  });

  it("adds a person by ID or by email and name, reads the account's email, and treats success false as refused", async () => {
    const bodies: string[] = [];
    let reply: unknown = { success: true, errors: {} };
    const f = (async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body ?? ""));
      return Response.json(reply);
    }) as unknown as typeof fetch;
    const sw = splitwiseLive("cid", "secret", f);
    await sw.addUserToGroup("tok", 9, { userId: 42 });
    expect(bodies.at(-1)).toBe("group_id=9&user_id=42");
    await sw.addUserToGroup("tok", 9, { email: "max@example.com", firstName: "Max", lastName: "" });
    expect(bodies.at(-1)).toBe("group_id=9&email=max%40example.com&first_name=Max&last_name=");
    reply = { success: false, errors: {} };
    await expect(sw.addUserToGroup("tok", 9, { userId: 42 })).rejects.toThrow(/didn't add/);
    reply = { user: { id: 42, email: "max@example.com", first_name: "Max", last_name: "Lee" } };
    expect(await sw.currentUser("tok")).toEqual({ id: 42, email: "max@example.com", firstName: "Max", lastName: "Lee" });
  });

  it("moves a covered person's share to whoever pays for them", () => {
    expect(applyCovers([{ userId: "a", shareMinor: 100 }, { userId: "b", shareMinor: 100 }, { userId: "c", shareMinor: 100 }], [{ coveredId: "c", payerId: "b" }])).toEqual([
      { userId: "a", shareMinor: 100 },
      { userId: "b", shareMinor: 200 },
    ]);
  });
});
