import "server-only";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

/**
 * A US mobile number in E.164 (+12125550123), or null. US only: Canada,
 * Puerto Rico and other +1 countries are refused, as are landlines.
 */
export function usMobileE164(input: string): string | null {
  const s = input.trim();
  if (!s || s.length > 30) return null;
  const p = parsePhoneNumberFromString(s, "US");
  if (!p || p.country !== "US" || p.ext || !p.isValid()) return null;
  const type = p.getType();
  if (type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") return null;
  return p.number;
}
