"use client";

import { useActionState } from "react";
import { ErrorText, Muted, buttonClass, inputClass, labelClass } from "@/components/ui";
import { type AddEmailState, addEmailStep } from "@/app/profile/email/actions";

/** Shown only to people whose account has no real email yet. */
export function AddEmail() {
  const [state, action, pending] = useActionState<AddEmailState, FormData>(addEmailStep, { step: "email" });
  if (state.step === "done") return <Muted>You can now sign in with {state.email}.</Muted>;
  return (
    <form action={action} className="space-y-3" aria-label="Add an email for signing in">
      {state.step === "code" ? (
        <>
          <input type="hidden" name="intent" value="verify" />
          <input type="hidden" name="email" value={state.email} />
          <label className={labelClass} htmlFor="add-email-code">
            Code sent to {state.email}
          </label>
          <input id="add-email-code" name="code" inputMode="numeric" autoComplete="one-time-code" className={inputClass} required />
        </>
      ) : (
        <>
          <label className={labelClass} htmlFor="add-email">
            Email for signing in on the web
          </label>
          <input id="add-email" name="email" type="email" autoComplete="email" defaultValue={state.email} className={inputClass} required />
          <Muted>Optional. Without one, text LINK and we&apos;ll send you a sign-in link.</Muted>
        </>
      )}
      {state.error && <ErrorText>{state.error}</ErrorText>}
      <button type="submit" className={buttonClass} disabled={pending}>
        {state.step === "code" ? "Confirm email" : "Send code"}
      </button>
    </form>
  );
}
