import { createHash, randomBytes } from "node:crypto";

/** Single-use sign-in links expire after 30 minutes. */
export const LINK_TOKEN_TTL_MINUTES = 30;

/** 32 random bytes, URL-safe. Only its hash is stored. */
export function newLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isWellFormedLinkToken(raw: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(raw);
}

export function hashLinkToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

/** Destinations must be a same-site path the schema accepts. */
export function isValidDestination(path: string): boolean {
  return /^\/[A-Za-z0-9/_\-?=&]*$/.test(path) && !path.startsWith("//");
}
