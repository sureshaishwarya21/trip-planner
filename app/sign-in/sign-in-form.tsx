"use client";

import { useActionState, useState } from "react";
import { signInStep, type SignInState } from "@/app/sign-in/actions";
import { ErrorText, Muted, buttonClass, inputClass, secondaryButtonClass } from "@/components/ui";

export function SignInForm({ next, existingOnly = false }: { next: string; existingOnly?: boolean }) {
  const [restart, setRestart] = useState(0);
  return <Steps key={restart} next={next} existingOnly={existingOnly} onRestart={() => setRestart((n) => n + 1)} />;
}

function Steps({ next, existingOnly, onRestart }: { next: string; existingOnly: boolean; onRestart: () => void }) {
  const [state, act, pending] = useActionState<SignInState, FormData>(signInStep, { step: "email" });

  if (state.step === "code") {
    const sent = state;
    const error = state.error;
    return (
      <div className="flex flex-col gap-4">
        <Muted>
          We sent a 6-digit code to <strong className="text-zinc-900 dark:text-zinc-100">{sent.email}</strong>. It can
          take a minute, and the first one may land in spam.
        </Muted>
        <form action={act} className="flex flex-col gap-3">
          <input type="hidden" name="intent" value="verify" />
          <input type="hidden" name="email" value={sent.email} />
          <input type="hidden" name="next" value={next} />
          <label htmlFor="code" className="text-sm font-medium">
            Code
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={12}
            required
            autoFocus
            className={`${inputClass} text-center text-2xl tracking-[0.4em]`}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Checking..." : "Sign in"}
          </button>
        </form>
        <button type="button" onClick={onRestart} className={secondaryButtonClass}>
          Use a different email or send a new code
        </button>
      </div>
    );
  }

  return (
    <form action={act} className="flex flex-col gap-3">
      <input type="hidden" name="intent" value="send" />
      <input type="hidden" name="next" value={next} />
      {existingOnly && <input type="hidden" name="existing" value="1" />}
      <label htmlFor="email" className="text-sm font-medium">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        defaultValue={state.email}
        required
        autoFocus
        className={inputClass}
      />
      {state.error ? <ErrorText>{state.error}</ErrorText> : null}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Sending..." : "Email me a code"}
      </button>
    </form>
  );
}
