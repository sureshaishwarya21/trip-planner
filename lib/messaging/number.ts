/**
 * The app's texting number, for "text us" links and buttons. Empty when the
 * deployment has no messaging line set up yet; callers hide the link then.
 */
export function messagingNumber(env: Record<string, string | undefined> = process.env): string {
  return env.MESSAGING_FROM_NUMBER ?? "";
}

/** An sms: link that opens a text to the app, with an optional prefilled body. */
export function smsHref(body?: string, number = messagingNumber()): string | null {
  if (!number) return null;
  return body ? `sms:${number}&body=${encodeURIComponent(body)}` : `sms:${number}`;
}

/** +15550104477 as (555) 010-4477; other numbers as given. */
export function formatNumber(number = messagingNumber()): string {
  const m = number.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : number;
}
