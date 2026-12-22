"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { buttonClass, Card, ErrorText, inputClass, labelClass, Muted } from "@/components/ui";
import { saveField } from "@/app/profile/actions";

/** Asks for the signed-in person's name when their profile has none, so friends never see "No name yet" on invites or the dashboard. */
export function NameNeeded() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Add the name your friends know you by.");
      return;
    }
    start(async () => {
      const r = await saveField("display_name", name.trim());
      if (!r.ok) setError(r.error);
      else router.refresh();
    });
  };
  return (
    <Card label="Add your name" className="flex flex-col gap-3 border-accent">
      <h2 className="font-semibold">What should your friends call you?</h2>
      <Muted>Your name shows on invites and on everyone&apos;s trip page.</Muted>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name-needed" className={labelClass}>
            Your name
          </label>
          <input id="name-needed" className={inputClass} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving..." : "Save my name"}
        </button>
      </form>
    </Card>
  );
}
