/**
 * Rough balances: "about 80,000", "80k", "1.2m", "~45000". Whole points,
 * rounded to the nearest 1,000 above 10,000, since only a rough figure is
 * kept. Null when the text isn't a balance.
 */
export function parseRoughBalance(text: string): number | null {
  const t = text.toLowerCase().replace(/about|around|roughly|approx(imately)?|~|points?|pts|miles|,|\s/g, "");
  const m = /^(\d+(?:\.\d+)?)(k|m)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "m" ? 1_000_000 : m[2] === "k" ? 1_000 : 1);
  if (!Number.isFinite(n) || n < 0 || n > 50_000_000) return null;
  return n >= 10_000 ? Math.round(n / 1000) * 1000 : Math.round(n);
}
