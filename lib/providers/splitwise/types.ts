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
  currentUser(token: string): Promise<{ id: number }>;
  createGroup(token: string, name: string, memberIds: number[]): Promise<{ id: number }>;
  addUserToGroup(token: string, groupId: number, userId: number): Promise<void>;
  createExpense(token: string, e: SplitwiseExpense): Promise<{ id: number }>;
}

export class SplitwiseError extends Error {}
