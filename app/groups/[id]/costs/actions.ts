"use server";

import { refresh } from "next/cache";
import { getActor } from "@/lib/auth/session";
import { type Actor, CoreError } from "@/lib/core/actor";
import {
  addExpense,
  answerDidYouPay,
  markPaid,
  type NewExpense,
  recordPayLinkOpen,
  removeCover,
  removeExpense,
  setCover,
  setMyPayHandles,
  setSponsorship,
  undoPayment,
} from "@/lib/core/money";
import type { PayMethod } from "@/lib/payments/links";
import { disconnectSplitwise, type PushResult, pushTripToSplitwise } from "@/lib/splitwise/sync";

export type CostResult = { ok: true; push?: PushResult } | { ok: false; error: string };

async function act(run: (actor: Actor) => Promise<PushResult | void>, quiet = false): Promise<CostResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You've been signed out. Sign in again." };
  try {
    const push = await run(actor);
    if (!quiet) refresh();
    return push ? { ok: true, push } : { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof CoreError ? e.message : "Couldn't save. Try again." };
  }
}

export const addCostAction = async (groupId: string, e: NewExpense) => act(async (a) => void (await addExpense(a, groupId, e)));
export const removeCostAction = async (expenseId: string) => act((a) => removeExpense(a, expenseId));
export const coverAction = async (groupId: string, coveredId: string, payerId?: string) => act((a) => setCover(a, groupId, coveredId, payerId));
export const uncoverAction = async (groupId: string, coveredId: string) => act((a) => removeCover(a, groupId, coveredId));
export const sponsorAction = async (groupId: string, amountMinor: number | null) => act((a) => setSponsorship(a, groupId, amountMinor));
export const markPaidAction = async (groupId: string, p: { from: string; to: string; amountMinor: number; method?: "cash" | "other" | PayMethod }) =>
  act(async (a) => void (await markPaid(a, groupId, p)));
export const undoPaymentAction = async (paymentId: string) => act((a) => undoPayment(a, paymentId));
/** Records the click without refreshing, so the payer's app opens without a page reload. */
export const payLinkOpenedAction = async (groupId: string, o: { to: string; amountMinor: number; method: PayMethod }) => act((a) => recordPayLinkOpen(a, groupId, o), true);
export const didYouPayAction = async (groupId: string, to: string, paid: boolean) => act((a) => answerDidYouPay(a, groupId, to, paid));
export const payHandlesAction = async (raw: { venmo?: string; cashapp?: string; paypal?: string }) => act(async (a) => void (await setMyPayHandles(a, raw)));
export const splitwisePushAction = async (groupId: string) => act((a) => pushTripToSplitwise(a, groupId));
export const splitwiseDisconnectAction = async () => act((a) => disconnectSplitwise(a));
