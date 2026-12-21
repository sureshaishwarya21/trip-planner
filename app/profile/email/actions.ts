"use server";

import { isPlaceholderEmail, isSendableEmail, normalizeEmail } from "@/lib/auth/email";
import { requireActor } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type AddEmailState = { step: "email"; error?: string; email?: string } | { step: "code"; email: string; error?: string } | { step: "done"; email: string };

/**
 * People who joined by text have a placeholder address. Adding a real one
 * lets them sign in with an email code later, into the same account, so
 * there's never a second, empty account (QA finding 6).
 */
export async function addEmailStep(prev: AddEmailState, form: FormData): Promise<AddEmailState> {
  await requireActor("/profile");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email || !isPlaceholderEmail(auth.user.email)) return { step: "done", email: auth.user?.email ?? "" };

  const email = normalizeEmail(String(form.get("email") ?? ""));
  if (form.get("intent") !== "verify") {
    if (!isSendableEmail(email)) return { step: "email", email, error: "Enter a valid email address." };
    const { error } = await supabase.auth.updateUser({ email });
    if (error) {
      const taken = /already|registered|exists/i.test(error.message);
      return {
        step: "email",
        email,
        error: taken ? "That email is already used by another account. Sign in with it instead, or use a different one." : "We couldn't send a code right now. Try again in a minute.",
      };
    }
    return { step: "code", email };
  }

  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  if (code.length < 6 || code.length > 10) return { step: "code", email, error: "Enter the 6-digit code from the email." };
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email_change" });
  if (error) return { step: "code", email, error: "That code didn't work. Check it, or send a new one." };
  return { step: "done", email };
}
