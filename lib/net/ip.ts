import { createHmac } from "node:crypto";

/** A salted hash of an IP address, so limits can count visitors without keeping their address. */
export function hashIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex");
}

/** The visitor's IP as Vercel reports it: the first x-forwarded-for entry, then x-real-ip. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
