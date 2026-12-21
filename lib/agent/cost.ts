import { MODEL_PRICES } from "@/lib/config";

const FALLBACK = Object.values(MODEL_PRICES).reduce((a, b) => (b.output > a.output ? b : a));

/** What one call cost, in whole microdollars, rounded up. Pure, for tests and the spend log. */
export function costMicroUsd(model: string, usage: { input: number; cachedInput: number; output: number }): number {
  const key = Object.keys(MODEL_PRICES)
    .sort((a, b) => b.length - a.length)
    .find((k) => model === k || model.startsWith(`${k}-`));
  const p = key ? MODEL_PRICES[key] : FALLBACK;
  return Math.ceil(usage.input * p.input * 1.25 + usage.cachedInput * p.cachedInput + usage.output * p.output);
}

export function formatUsd(micro: number): string {
  return `$${(micro / 1_000_000).toFixed(2)}`;
}
