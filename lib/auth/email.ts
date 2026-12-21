/** The placeholder domain for accounts without a real email (iMessage users). */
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

/** `im-15555550100@users.invalid` for the iMessage number +15555550100. */
export function placeholderEmailFor(channel: "im", phone: string): string {
  if (!/^\+[1-9][0-9]{6,14}$/.test(phone)) throw new Error("Invalid phone number");
  return `${channel}-${phone.slice(1)}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}
