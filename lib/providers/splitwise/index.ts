import "server-only";
import { splitwiseFake } from "@/lib/providers/splitwise/fake";
import { splitwiseLive } from "@/lib/providers/splitwise/splitwise";
import type { Splitwise } from "@/lib/providers/splitwise/types";

type Env = Record<string, string | undefined>;

/** Live with SPLITWISE_CLIENT_ID and SPLITWISE_CLIENT_SECRET; the fake with SPLITWISE_FAKE=1 outside production; else off. */
export function splitwiseMode(env: Env = process.env): "live" | "fake" | "off" {
  if (env.SPLITWISE_CLIENT_ID && env.SPLITWISE_CLIENT_SECRET) return "live";
  if (env.SPLITWISE_FAKE === "1" && env.VERCEL_ENV !== "production") return "fake";
  return "off";
}

export function splitwise(env: Env = process.env): Splitwise | null {
  const mode = splitwiseMode(env);
  if (mode === "live") return splitwiseLive(env.SPLITWISE_CLIENT_ID!.trim(), env.SPLITWISE_CLIENT_SECRET!.trim());
  if (mode === "fake") return splitwiseFake();
  return null;
}
