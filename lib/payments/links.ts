/**
 * Prefilled pay links. Every app's URL format lives in this one file, so a
 * format change is a one-line fix. Nothing here moves money: each link opens
 * the payer's own app with the amount (and a note, where the app takes one).
 */
import { minorDigits } from "@/lib/money";

export type PayMethod = "venmo" | "cashapp" | "paypal";
export type PayHandles = { venmo?: string | null; cashapp?: string | null; paypal?: string | null };
export type PayLink = { method: PayMethod; label: string; href: string; takesNote: boolean };

/** "12.50" from 1250 minor units (no symbol, no thousands separator). */
export function plainAmount(minor: number, currency: string): string {
  const d = minorDigits(currency);
  return (minor / 10 ** d).toFixed(d);
}

/** Venmo: https://venmo.com/{username}?txn=pay&amount=12.50&note=... (USD only). */
export function venmoLink(username: string, minor: number, note: string): string {
  const q = new URLSearchParams({ txn: "pay", amount: plainAmount(minor, "USD"), note });
  return `https://venmo.com/${encodeURIComponent(username)}?${q.toString().replace(/\+/g, "%20")}`;
}

/** Cash App: https://cash.app/$cashtag/12.50 (USD; Cash App takes no note in the link). */
export function cashAppLink(cashtag: string, minor: number): string {
  return `https://cash.app/$${encodeURIComponent(cashtag)}/${plainAmount(minor, "USD")}`;
}

/** PayPal.me: https://www.paypal.me/{name}/12.50USD (takes a currency; no note in the link). */
export function payPalLink(name: string, minor: number, currency: string): string {
  return `https://www.paypal.me/${encodeURIComponent(name)}/${plainAmount(minor, currency)}${currency}`;
}

/** The links the payee can take, in the order to show them. Venmo and Cash App are USD only. */
export function payLinks(to: PayHandles, minor: number, currency: string, note: string): PayLink[] {
  const out: PayLink[] = [];
  if (to.venmo && currency === "USD") out.push({ method: "venmo", label: "Venmo", href: venmoLink(to.venmo, minor, note), takesNote: true });
  if (to.cashapp && currency === "USD") out.push({ method: "cashapp", label: "Cash App", href: cashAppLink(to.cashapp, minor), takesNote: false });
  if (to.paypal) out.push({ method: "paypal", label: "PayPal", href: payPalLink(to.paypal, minor, currency), takesNote: false });
  return out;
}

/** Cleans what someone typed into a handle: drops a leading @ or $ and any URL around it. */
export function cleanHandle(method: PayMethod, raw: string): string | null {
  let v = raw.trim();
  v = v.replace(/^(https?:\/\/)?(www\.)?(venmo\.com\/(u\/)?|cash\.app\/|paypal\.me\/)/i, "").replace(/[/?#].*$/, "");
  v = v.replace(/^[@$]/, "");
  const ok = { venmo: /^[A-Za-z0-9_-]{5,30}$/, cashapp: /^[A-Za-z][A-Za-z0-9_]{0,19}$/, paypal: /^[A-Za-z0-9]{1,20}$/ }[method];
  return ok.test(v) ? v : null;
}
