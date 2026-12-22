export type SplitwiseUser = { id: number; email: string | null; firstName: string; lastName: string };
export type SplitwiseUserShare = { splitwiseUserId: number; paidMinor: number; owedMinor: number };
export type SplitwiseExpense = {
  groupId: number;
  description: string;
  costMinor: number;
  currency: string;
  users: SplitwiseUserShare[];
  /** A settle-up payment rather than a cost. */
  payment?: boolean;
};

export interface Splitwise {
  readonly mode: "live" | "fake";
  authUrl(o: { state: string; redirectUri: string }): string;
  exchange(code: string, redirectUri: string): Promise<{ accessToken: string }>;
  currentUser(token: string): Promise<SplitwiseUser>;
  /** Creates a group with only the token's owner in it; add others with addUserToGroup. */
  createGroup(token: string, name: string): Promise<{ id: number }>;
  /** By Splitwise user ID, or by email and name. Throws if Splitwise refuses. */
  addUserToGroup(token: string, groupId: number, who: { userId: number } | { email: string; firstName: string; lastName: string }): Promise<void>;
  createExpense(token: string, e: SplitwiseExpense): Promise<{ id: number }>;
}

export class SplitwiseError extends Error {}
