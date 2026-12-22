import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Calendar secrets (Google refresh tokens, iCal URLs) are encrypted at rest
 * with AES-256-GCM under CALENDAR_TOKEN_KEY, a 32-byte key in base64. The
 * database only ever holds the ciphertext.
 */
function key(env: Record<string, string | undefined> = process.env): Buffer {
  const raw = env.CALENDAR_TOKEN_KEY;
  const k = raw ? Buffer.from(raw.trim(), "base64") : null;
  if (!k || k.length !== 32) throw new Error("CALENDAR_TOKEN_KEY must be 32 bytes in base64");
  return k;
}

export function hasCalendarKey(env: Record<string, string | undefined> = process.env): boolean {
  try {
    key(env);
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string, env?: Record<string, string | undefined>): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(env), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decryptSecret(sealed: string, env?: Record<string, string | undefined>): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("Unknown secret format");
  const decipher = createDecipheriv("aes-256-gcm", key(env), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
