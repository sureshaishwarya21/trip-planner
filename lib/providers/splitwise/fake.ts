import { type Splitwise, type SplitwiseExpense, SplitwiseError } from "@/lib/providers/splitwise/types";

/**
 * A recording stand-in for Splitwise (SPLITWISE_FAKE=1, never in
 * production). Tokens are "fake-<user>"; every call is recorded. Tests can
 * make adding by ID fail (as Splitwise may for people who aren't friends)
 * and refuse given emails.
 */
export const fakeSplitwiseLog: { op: string; token: string; data: unknown }[] = [];
let nextId = 1000;

export function splitwiseFake(o: { refuseById?: boolean; refuseEmails?: string[] } = {}): Splitwise {
  const userId = (token: string) => {
    let h = 0;
    for (const c of token) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return 100000 + (h % 800000);
  };
  return {
    mode: "fake",
    authUrl({ state, redirectUri }) {
      // Goes straight back to the callback, as if the person approved.
      return `${redirectUri}?code=fake-code&state=${encodeURIComponent(state)}`;
    },
    async exchange(code) {
      return { accessToken: `fake-${code}-${nextId++}` };
    },
    async currentUser(token) {
      const slug = token.replace(/[^a-z0-9-]/gi, "").toLowerCase();
      return { id: userId(token), email: `${slug}@example.com`, firstName: slug, lastName: "" };
    },
    async createGroup(token, name) {
      fakeSplitwiseLog.push({ op: "create_group", token, data: { name } });
      return { id: nextId++ };
    },
    async addUserToGroup(token, groupId, who) {
      if ("userId" in who ? o.refuseById : o.refuseEmails?.includes(who.email)) throw new SplitwiseError("Splitwise didn't add them");
      fakeSplitwiseLog.push({ op: "add_user_to_group", token, data: { groupId, ...who } });
    },
    async createExpense(token, e: SplitwiseExpense) {
      fakeSplitwiseLog.push({ op: "create_expense", token, data: e });
      return { id: nextId++ };
    },
  };
}
