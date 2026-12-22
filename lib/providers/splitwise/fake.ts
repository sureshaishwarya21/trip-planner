import type { Splitwise, SplitwiseExpense } from "@/lib/providers/splitwise/types";

/**
 * A recording stand-in for Splitwise (SPLITWISE_FAKE=1, never in
 * production). Tokens are "fake-<user>"; every call is recorded.
 */
export const fakeSplitwiseLog: { op: string; token: string; data: unknown }[] = [];
let nextId = 1000;

export function splitwiseFake(): Splitwise {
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
      return { id: userId(token) };
    },
    async createGroup(token, name, memberIds) {
      fakeSplitwiseLog.push({ op: "create_group", token, data: { name, memberIds } });
      return { id: nextId++ };
    },
    async addUserToGroup(token, groupId, uid) {
      fakeSplitwiseLog.push({ op: "add_user_to_group", token, data: { groupId, userId: uid } });
    },
    async createExpense(token, e: SplitwiseExpense) {
      fakeSplitwiseLog.push({ op: "create_expense", token, data: e });
      return { id: nextId++ };
    },
  };
}
