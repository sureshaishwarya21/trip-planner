"use client";

import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { Mark } from "@/components/mark";
import { APP_NAME } from "@/lib/config";
import { CONSENT_TEXT } from "@/lib/waitlist/consent";
import { FIRST_REPLY, MAX_INPUT, OPENING, PLACEHOLDER, respond, type Step, SUGGESTIONS } from "@/app/landing/script";

/**
 * The signed-out home page: one screen (logo, headline, Try it now, sign-in
 * link) and a scripted text-thread preview on the same page. Everything in
 * the preview stays in this component's state: no network, no storage, gone
 * on Back or refresh. Only the signup at the end sends anything (the number).
 */

const REPLY_DELAY_MS = 900;

type Msg = { id: number; me: boolean; text: string };
type View = "home" | "chat";
type SignupError = "invalid_phone" | "consent" | "rate_limited" | "server";

const ERROR_TEXT: Record<SignupError, string> = {
  invalid_phone: "That doesn't look like a US mobile number. Try 10 digits, like 212 555 0123.",
  consent: "Tick the box so we're allowed to text you.",
  rate_limited: "Too many tries. Try again in a few minutes.",
  server: "Something went wrong on our end. Try again.",
};

export function Landing() {
  const [view, setView] = useState<View>("home");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [step, setStep] = useState<Step>("trip");
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const nextId = useRef(1);
  const openedAt = useRef(0);
  const tryRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusTry = useRef(false);
  const [signupKey, setSignupKey] = useState(0);

  const cancel = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => cancel, [cancel]);

  const add = useCallback((me: boolean, text: string) => {
    const id = nextId.current++;
    setMsgs((m) => m.concat({ id, me, text }));
  }, []);

  /** Quorum's replies, one every 900ms after a "typing" line; the step changes with the last one. */
  const reply = useCallback(
    (texts: string[], next: Step) => {
      setTyping(true);
      texts.forEach((text, i) => {
        timers.current.push(
          setTimeout(() => {
            add(false, text);
            if (i === texts.length - 1) {
              setTyping(false);
              setStep(next);
            }
          }, REPLY_DELAY_MS * (i + 1)),
        );
      });
    },
    [add],
  );

  const begin = useCallback(() => {
    cancel();
    openedAt.current = performance.now();
    nextId.current = 1;
    setMsgs([{ id: nextId.current++, me: true, text: OPENING }]);
    setDraft("");
    setStep("trip");
    setSignupKey((k) => k + 1);
    setView("chat");
    reply([FIRST_REPLY], "trip");
    // Focus the input once it's on screen (also after Start over).
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [cancel, reply]);

  const back = () => {
    cancel();
    setMsgs([]);
    setDraft("");
    setTyping(false);
    setStep("trip");
    setSignupKey((k) => k + 1);
    focusTry.current = true;
    setView("home");
  };

  useEffect(() => {
    if (view === "home" && focusTry.current) {
      focusTry.current = false;
      tryRef.current?.focus();
    }
  }, [view]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, typing]);

  const send = (raw: string) => {
    const text = raw.slice(0, MAX_INPUT).trim();
    if (!text || typing || step === "done") return;
    add(true, text);
    setDraft("");
    const { replies, next } = respond(step, text);
    reply(replies, next);
    // A tapped suggestion disappears while Quorum types; keep keyboard focus in the composer.
    inputRef.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };

  if (view === "home") {
    return (
      <div className="landing flex min-h-dvh flex-col items-center px-5 pb-6 pt-6">
        <main className="flex w-full max-w-[980px] flex-1 flex-col items-center justify-center text-center">
          <div className="w-[min(320px,68vw)] [&_img]:h-auto [&_img]:w-full">
            <Logo height={82} />
          </div>
          <h1 className="mt-12 font-display text-[clamp(40px,6.6vw,80px)] font-bold leading-[1.02] tracking-[-0.03em] text-heading [text-wrap:balance]">
            {APP_NAME} gets the trip out of the groupchat
          </h1>
          <button
            ref={tryRef}
            type="button"
            onClick={begin}
            className="mt-11 min-h-[60px] rounded-2xl bg-primary px-9 text-xl font-semibold text-on-primary transition-colors hover:bg-heading"
          >
            Try it now
          </button>
        </main>
        <p className="mt-10 text-sm">
          <Link href="/sign-in" prefetch={false} className="inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-ink">
            Already planning a trip? Sign in
          </Link>
        </p>
      </div>
    );
  }

  const suggestions = SUGGESTIONS[step];
  const blocked = typing || step === "done";
  return (
    <div className="landing flex min-h-dvh items-center justify-center p-3 sm:p-6">
      <section
        aria-label={`${APP_NAME} preview`}
        className="flex h-[min(760px,calc(100dvh-24px))] w-full max-w-[430px] flex-col overflow-hidden rounded-3xl border border-line bg-bg sm:h-[min(760px,calc(100dvh-48px))]"
      >
        <header className="flex flex-none items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <button type="button" onClick={back} aria-label="Back" className="-ml-2.5 flex size-11 items-center justify-center rounded-full">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-primary">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <div className="flex size-10 flex-none items-center justify-center rounded-full bg-surface-2 text-primary">
            <Mark className="size-7" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="text-base font-semibold leading-tight text-ink">{APP_NAME}</h1>
            <span className="text-[13px] text-muted">Preview, no real texts are sent</span>
          </div>
          <button type="button" onClick={begin} className="-mr-2 min-h-11 flex-none rounded-lg px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline">
            Start over
          </button>
        </header>

        <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-4">
          <div role="log" aria-live="polite" aria-label="Messages" className="flex flex-col gap-2.5">
            {msgs.map((m) => (
              <p
                key={m.id}
                className={
                  m.me
                    ? "max-w-[82%] self-end whitespace-pre-line rounded-[18px_18px_4px_18px] border border-me-bubble bg-me-bubble px-3.5 py-2.5 text-base leading-snug text-on-me-bubble [overflow-wrap:anywhere]"
                    : "max-w-[82%] self-start whitespace-pre-line rounded-[18px_18px_18px_4px] border border-line bg-surface px-3.5 py-2.5 text-base leading-snug text-ink [overflow-wrap:anywhere]"
                }
              >
                {m.text}
              </p>
            ))}
          </div>
          {typing ? <p className="self-start px-1.5 py-1 text-sm text-muted">{APP_NAME} is typing</p> : null}
          {step === "done" ? (
            <button type="button" onClick={begin} className="min-h-11 self-start rounded-xl bg-surface-2 px-3.5 py-2 text-[15px] font-semibold text-heading">
              Start over
            </button>
          ) : null}
        </div>

        <div className="flex flex-none flex-col gap-2.5 border-t border-line bg-surface px-4 pb-4 pt-3">
          {step === "done" ? (
            <Signup key={signupKey} openedAt={openedAt} />
          ) : (
            <>
              {suggestions.length && !typing ? (
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => send(label)}
                      aria-disabled={blocked || undefined}
                      className="min-h-11 rounded-xl bg-surface-2 px-3.5 py-2 text-left text-[15px] font-semibold text-heading aria-disabled:opacity-60"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <label htmlFor="landing-msg" className="sr-only">
                  Message
                </label>
                <input
                  ref={inputRef}
                  id="landing-msg"
                  type="text"
                  autoComplete="off"
                  maxLength={MAX_INPUT}
                  placeholder={PLACEHOLDER[step]}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKey}
                  className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-bg px-4 text-base text-ink placeholder:text-muted"
                />
                <button
                  type="button"
                  onClick={() => send(draft)}
                  aria-label="Send"
                  aria-disabled={blocked || !draft.trim() || undefined}
                  className="flex size-11 flex-none items-center justify-center rounded-full bg-primary text-on-primary hover:bg-heading aria-disabled:opacity-60"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 19V5M5 12l7-7 7 7" />
                  </svg>
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** The waitlist form: the only part of the page that talks to the server. */
function Signup({ openedAt }: { openedAt: { current: number } }) {
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<SignupError | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  const ids = { phoneErr: useId(), consentErr: useId() };

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);
  // The message box goes away when the form appears; if focus went with it, move it here.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) phoneRef.current?.focus({ preventScroll: true });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!consent) {
      setError("consent");
      consentRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    let result: SignupError | null = "server";
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, consent, website, elapsedMs: Math.round(performance.now() - openedAt.current) }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: SignupError } | null;
      result = body?.ok ? null : body?.error && body.error in ERROR_TEXT ? body.error : "server";
    } catch {
      result = "server";
    }
    setBusy(false);
    if (!result) {
      setDone(true);
      return;
    }
    setError(result);
    (result === "consent" ? consentRef : phoneRef).current?.focus();
  };

  if (done) {
    return (
      <p ref={doneRef} tabIndex={-1} role="status" className="rounded-xl bg-good-bg px-4 py-3 text-base font-medium text-heading">
        You&apos;re on the list. We&apos;ll text you when it&apos;s ready.
      </p>
    );
  }

  const phoneError = error && error !== "consent" ? error : null;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-busy={busy}>
      <div className="flex flex-col gap-1">
        <label htmlFor="landing-phone" className="text-sm font-medium text-ink">
          Mobile number
        </label>
        <input
          ref={phoneRef}
          id="landing-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          placeholder="(212) 555-0123"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={phoneError ? true : undefined}
          aria-describedby={phoneError ? ids.phoneErr : undefined}
          className="min-h-11 rounded-xl border border-line bg-bg px-4 text-base text-ink placeholder:text-muted"
        />
        {phoneError ? (
          <p id={ids.phoneErr} className="text-sm text-accent-text">
            {ERROR_TEXT[phoneError]}
          </p>
        ) : null}
      </div>
      {/* Hidden from people and screen readers; bots fill it. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden">
        <label htmlFor="landing-website">Website</label>
        <input id="landing-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 items-start gap-3 text-sm leading-snug text-ink">
          <input
            ref={consentRef}
            type="checkbox"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (e.target.checked && error === "consent") setError(null);
            }}
            aria-invalid={error === "consent" ? true : undefined}
            aria-describedby={error === "consent" ? ids.consentErr : undefined}
            className="mt-0.5 size-5 flex-none accent-[var(--primary)]"
          />
          <span>{CONSENT_TEXT}</span>
        </label>
        {error === "consent" ? (
          <p id={ids.consentErr} className="text-sm text-accent-text">
            {ERROR_TEXT.consent}
          </p>
        ) : null}
      </div>
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 rounded-full bg-primary px-5 py-2.5 text-base font-semibold text-on-primary hover:bg-heading disabled:opacity-70"
      >
        {busy ? "Adding you..." : "Text me when it's ready"}
      </button>
      <p className="flex justify-center gap-4 text-xs text-muted">
        {/* New tab, so the thread and anything typed stay put. */}
        <a href="/privacy" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">
          Privacy<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a href="/terms" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink">
          Terms<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </form>
  );
}
