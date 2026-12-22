import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * Phone numbers a guest types about their friends are never stored on the
 * server. They live in an encrypted, httpOnly cookie in the guest's own
 * browser until the guest signs in and confirms the list. The key is derived
 * from WAITLIST_HASH_SALT (a random server secret) for this one purpose.
 */
const ContactsSchema = z.object({
  /** The guest session these belong to, so a stale cookie can't attach to a new session. */
  session: z.string().uuid(),
  people: z.array(z.object({ name: z.string().min(1).max(80), phone: z.string().min(7).max(32) })).max(40),
});
export type GuestContacts = z.infer<typeof ContactsSchema>;

function key(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "quorum", "guest-contacts", 32));
}

export function sealContacts(c: GuestContacts, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(ContactsSchema.parse(c)), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Null for anything tampered with, expired, or for another session. */
export function openContacts(sealed: string | undefined, secret: string, session: string): GuestContacts | null {
  if (!sealed) return null;
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = ContactsSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.session === session ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Sets or replaces a person's number; one entry per name. */
export function withContact(c: GuestContacts, name: string, phone: string): GuestContacts {
  const people = c.people.filter((p) => p.name.toLowerCase() !== name.trim().toLowerCase());
  people.push({ name: name.trim(), phone: phone.trim() });
  return { ...c, people: people.slice(-40) };
}

export function withoutContact(c: GuestContacts, name: string): GuestContacts {
  return { ...c, people: c.people.filter((p) => p.name.toLowerCase() !== name.trim().toLowerCase()) };
}
