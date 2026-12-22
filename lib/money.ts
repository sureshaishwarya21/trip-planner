/**
 * Money is stored as integer minor units (cents) with an ISO 4217 code.
 * Zero-decimal currencies such as JPY have no minor unit, so 1 yen is 1.
 */

/** Decimal places for a currency, from the platform's currency data. */
export function minorDigits(currency: string): number {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error(`Invalid currency code: ${currency}`);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions()
    .maximumFractionDigits ?? 2;
}

/**
 * Converts a decimal amount string or number ("1,234.50", 1234.5) into
 * minor units, rounding half away from zero at the currency's precision.
 */
export function toMinor(amount: string | number, currency: string): number {
  const digits = minorDigits(currency);
  const text = typeof amount === "number" ? amount.toFixed(Math.min(digits + 2, 20)) : amount;
  const cleaned = text.replace(/[,\s]/g, "");
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) throw new Error(`Invalid amount: ${amount}`);
  const [, sign, whole, frac = ""] = match;
  const kept = frac.slice(0, digits).padEnd(digits, "0");
  let minor = BigInt(whole + kept);
  if (frac.length > digits && Number(frac[digits]) >= 5) minor += BigInt(1);
  const value = Number(minor);
  if (!Number.isSafeInteger(value)) throw new Error("Amount too large");
  return sign && value !== 0 ? -value : value;
}

/** Formats minor units for display, e.g. 123450 USD -> "$1,234.50", 5000 JPY -> "¥5,000". */
export function formatMinor(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(
    minor / 10 ** digits,
  );
}
