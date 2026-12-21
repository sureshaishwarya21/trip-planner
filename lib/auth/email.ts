/** The placeholder domain for accounts without a real email (Telegram users). */
export const PLACEHOLDER_EMAIL_DOMAIN = "users.invalid";

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Addresses under .invalid can never receive mail; no code path may send to one. */
export function isPlaceholderEmail(email: string): boolean {
  return normalizeEmail(email).endsWith(".invalid");
}

export function isSendableEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (email.length > 254 || isPlaceholderEmail(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function placeholderEmailFor(channel: "tg", externalId: string): string {
  if (!/^[0-9]+$/.test(externalId)) throw new Error("Invalid external ID");
  return `${channel}-${externalId}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}
