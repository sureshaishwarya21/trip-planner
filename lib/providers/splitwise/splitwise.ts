import "server-only";
import { minorDigits } from "@/lib/money";
import { type Splitwise, type SplitwiseExpense, SplitwiseError } from "@/lib/providers/splitwise/types";

/**
 * Splitwise API v3 (free, self-serve app registration). Each person connects
 * their own account with OAuth 2; the organizer's token creates the trip
 * group and adds costs with each person's paid and owed shares.
 */
const BASE = "https://secure.splitwise.com";

const decimal = (minor: number, currency: string) => {
  const d = minorDigits(currency);
  return (minor / 10 ** d).toFixed(d);
};

/** Splitwise's flattened form fields: users__0__user_id, users__0__paid_share, ... */
export function expenseForm(e: SplitwiseExpense): Record<string, string> {
  const f: Record<string, string> = {
    cost: decimal(e.costMinor, e.currency),
    description: e.description.slice(0, 120),
    currency_code: e.currency,
    group_id: String(e.groupId),
  };
  if (e.payment) f.payment = "true";
  e.users.forEach((u, i) => {
    f[`users__${i}__user_id`] = String(u.splitwiseUserId);
    f[`users__${i}__paid_share`] = decimal(u.paidMinor, e.currency);
    f[`users__${i}__owed_share`] = decimal(u.owedMinor, e.currency);
  });
  return f;
}

export function splitwiseLive(clientId: string, clientSecret: string, fetcher: typeof fetch = fetch): Splitwise {
  const call = async (token: string, path: string, form?: Record<string, string>) => {
    const res = await fetcher(`${BASE}/api/v3.0/${path}`, {
      method: form ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      body: form ? new URLSearchParams(form).toString() : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new SplitwiseError(`Splitwise ${res.status}`);
    const j = await res.json();
    const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors).flat());
    if (errs?.length) throw new SplitwiseError(`Splitwise: ${String(errs[0]).slice(0, 120)}`);
    return j;
  };
  return {
    mode: "live",
    authUrl({ state, redirectUri }) {
      const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, state });
      return `${BASE}/oauth/authorize?${q}`;
    },
    async exchange(code, redirectUri) {
      const res = await fetcher(`${BASE}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri }).toString(),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new SplitwiseError(`Splitwise token ${res.status}`);
      const j = await res.json();
      if (typeof j.access_token !== "string") throw new SplitwiseError("Splitwise gave no token");
      return { accessToken: j.access_token };
    },
    async currentUser(token) {
      const j = await call(token, "get_current_user");
      return { id: Number(j.user?.id) };
    },
    async createGroup(token, name, memberIds) {
      const form: Record<string, string> = { name: name.slice(0, 60), group_type: "trip" };
      memberIds.forEach((id, i) => (form[`users__${i}__user_id`] = String(id)));
      const j = await call(token, "create_group", form);
      return { id: Number(j.group?.id) };
    },
    async addUserToGroup(token, groupId, userId) {
      await call(token, "add_user_to_group", { group_id: String(groupId), user_id: String(userId) });
    },
    async createExpense(token, e) {
      const j = await call(token, "create_expense", expenseForm(e));
      return { id: Number(j.expenses?.[0]?.id) };
    },
  };
}
