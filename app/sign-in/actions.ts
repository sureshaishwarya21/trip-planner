"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSendableEmail, normalizeEmail } from "@/lib/auth/email";
import { safeNext } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/server";

/** Remembers where to go after sign-in when the person taps the emailed link instead of typing the code. */
const NEXT_COOKIE = "q_next";

export type SignInState =
  | { step: "email"; error?: string; email?: string }
  | { step: "code"; email: string; error?: string };

/**
 * One action for both steps, chosen by the submit button's `intent`, so the
 * flow also works before the page's JavaScript has loaded on a slow phone.
 */
export async function signInStep(prev: SignInState, form: FormData): Promise<SignInState> {
  return form.get("intent") === "verify" ? verifyCode(prev, form) : sendCode(prev, form);
}

async function sendCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  const next = safeNext(String(form.get("next") ?? "/"));
  if (!isSendableEmail(email)) {
    return { step: "email", email, error: "Enter a valid email address." };
  }

  // From a text-message link: sign in to an account that already has this email, never create one.
  const existingOnly = form.get("existing") === "1";
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: !existingOnly } });
  if (error && existingOnly && (error.status === 422 || /signups? not allowed|not found/i.test(error.message))) {
    return {
      step: "email",
      email,
      error: "No account uses that email yet. Text LINK to get a sign-in link, then add your email on your profile.",
    };
  }
  if (error) {
    const tooMany = error.status === 429 || /rate limit|security purposes/i.test(error.message);
    return {
      step: "email",
      email,
      error: tooMany
        ? "Too many codes were requested. Wait a minute, then try again."
        : "We couldn't send a code right now. Try again in a minute.",
    };
  }

  (await cookies()).set(NEXT_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600, path: "/" });
  return { step: "code", email };
}

async function verifyCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = normalizeEmail(String(form.get("email") ?? ""));
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const next = safeNext(String(form.get("next") ?? "/"));
  if (!isSendableEmail(email)) return { step: "email", error: "Enter a valid email address." };
  if (code.length < 6 || code.length > 10) {
    return { step: "code", email, error: "Enter the 6-digit code from the email." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error) {
    return { step: "code", email, error: "That code didn't work. Check it, or send a new one." };
  }
  (await cookies()).delete(NEXT_COOKIE);
  redirect(next);
}

/** The emailed link lands on a page with a button (mail scanners can't use it up), which calls this. */
export async function confirmEmailLink(form: FormData): Promise<void> {
  const tokenHash = String(form.get("token_hash") ?? "");
  const store = await cookies();
  const next = safeNext(store.get(NEXT_COOKIE)?.value);
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash)) redirect("/auth/confirm?error=1");

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  if (error) redirect("/auth/confirm?error=1");
  store.delete(NEXT_COOKIE);
  redirect(next);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
