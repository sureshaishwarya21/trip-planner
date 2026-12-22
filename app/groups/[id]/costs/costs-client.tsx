"use client";

import { useState, useTransition } from "react";
import { ErrorText, inputClass, labelClass, selectClass, smallButtonClass, smallSecondaryButtonClass } from "@/components/ui";
import {
  addCostAction,
  coverAction,
  type CostResult,
  didYouPayAction,
  markPaidAction,
  payHandlesAction,
  payLinkOpenedAction,
  removeCostAction,
  splitwisePushAction,
  sponsorAction,
  uncoverAction,
  undoPaymentAction,
} from "@/app/groups/[id]/costs/actions";
import { toMinor } from "@/lib/money";
import type { PayLink, PayMethod } from "@/lib/payments/links";

type Person = { userId: string; name: string };

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<CostResult>, after?: (r: CostResult & { ok: true }) => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!r.ok) setError(r.error);
      else after?.(r);
    });
  return { error, pending, run };
}

export function AddCost(props: { groupId: string; people: Person[]; me: string; organizer: boolean; currency: string }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(props.me);
  const [split, setSplit] = useState<string[]>(props.people.map((p) => p.userId));
  const [status, setStatus] = useState<string | null>(null);
  const { error, pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setStatus(null);
        let amountMinor: number;
        try {
          amountMinor = toMinor(amount, props.currency);
        } catch {
          amountMinor = 0;
        }
        run(() => addCostAction(props.groupId, { description, amountMinor, paidBy, splitWith: split }), () => {
          setDescription("");
          setAmount("");
          setStatus("Added");
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          What for
          <input className={`${inputClass} mt-1`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Groceries" maxLength={120} required />
        </label>
        <label className={labelClass}>
          Amount ({props.currency})
          <input className={`${inputClass} mt-1`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="120" required />
        </label>
      </div>
      {props.organizer ? (
        <label className={labelClass}>
          Paid by
          <select className={`${selectClass} mt-1`} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {props.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.userId === props.me ? `${p.name} (you)` : p.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <fieldset>
        <legend className={labelClass}>Split evenly between</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {props.people.map((p) => {
            const on = split.includes(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                aria-pressed={on}
                onClick={() => setSplit(on ? split.filter((x) => x !== p.userId) : [...split, p.userId])}
                className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-accent-bg text-accent-text" : "border-line"}`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <button className={smallButtonClass} disabled={pending || !split.length}>
          {pending ? "Adding..." : "Add cost"}
        </button>
        {status ? <span role="status" className="text-sm text-muted">{status}</span> : null}
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </form>
  );
}

export function RemoveCost({ id, label }: { id: string; label: string }) {
  const { error, pending, run } = useAction();
  return (
    <>
      <button type="button" className="text-xs text-muted underline underline-offset-2" disabled={pending} aria-label={`Remove ${label}`} onClick={() => run(() => removeCostAction(id))}>
        Remove
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}

/** Pay links that open the payer's app; tapping one records it so we can ask "did you pay?". */
export function PayButtons(props: { groupId: string; to: string; toName: string; amountMinor: number; amountLabel: string; links: PayLink[] }) {
  const [opened, setOpened] = useState(false);
  const { error, run } = useAction();
  if (opened) return <DidYouPay groupId={props.groupId} to={props.to} question={`Did you pay ${props.toName} ${props.amountLabel}?`} />;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.links.map((l) => (
        <a
          key={l.method}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className={smallButtonClass}
          onClick={() => {
            setOpened(true);
            run(() => payLinkOpenedAction(props.groupId, { to: props.to, amountMinor: props.amountMinor, method: l.method as PayMethod }));
          }}
        >
          Pay with {l.label}
        </a>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function DidYouPay({ groupId, to, question }: { groupId: string; to: string; question: string }) {
  const { error, pending, run } = useAction();
  return (
    <div role="group" aria-label="Did you pay?" className="flex flex-wrap items-center gap-2 rounded-xl bg-warn-bg p-2 text-sm">
      <span>{question}</span>
      <button type="button" className={smallButtonClass} disabled={pending} onClick={() => run(() => didYouPayAction(groupId, to, true))}>
        Yes, I paid
      </button>
      <button type="button" className={smallSecondaryButtonClass} disabled={pending} onClick={() => run(() => didYouPayAction(groupId, to, false))}>
        Not yet
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function MarkPaid(props: { groupId: string; from: string; to: string; amountMinor: number; label: string }) {
  const { error, pending, run } = useAction();
  return (
    <>
      <button type="button" className={smallSecondaryButtonClass} disabled={pending} aria-label={props.label} onClick={() => run(() => markPaidAction(props.groupId, { from: props.from, to: props.to, amountMinor: props.amountMinor, method: "other" }))}>
        Mark paid
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}

export function UndoPayment({ id, label }: { id: string; label: string }) {
  const { error, pending, run } = useAction();
  return (
    <>
      <button type="button" className="text-xs text-muted underline underline-offset-2" disabled={pending} aria-label={label} onClick={() => run(() => undoPaymentAction(id))}>
        Undo
      </button>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}

export function CoverSomeone(props: { groupId: string; people: Person[]; me: string; coveringIds: string[] }) {
  const [who, setWho] = useState("");
  const { error, pending, run } = useAction();
  const others = props.people.filter((p) => p.userId !== props.me);
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (who) run(() => coverAction(props.groupId, who), () => setWho(""));
        }}
      >
        <label className={`${labelClass} grow`}>
          I&apos;m paying for
          <select className={`${selectClass} mt-1`} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Pick someone</option>
            {others.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button className={smallSecondaryButtonClass} disabled={pending || !who}>
          Cover them
        </button>
      </form>
      {props.coveringIds.map((id) => (
        <p key={id} className="flex items-center gap-2 text-sm">
          You&apos;re covering {props.people.find((p) => p.userId === id)?.name ?? "someone"}.
          <button type="button" className="text-xs text-muted underline underline-offset-2" onClick={() => run(() => uncoverAction(props.groupId, id))}>
            Stop
          </button>
        </p>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function Sponsor(props: { groupId: string; currency: string; current: string | null }) {
  const [amount, setAmount] = useState("");
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          let m = 0;
          try {
            m = toMinor(amount, props.currency);
          } catch {}
          run(() => sponsorAction(props.groupId, m), () => setAmount(""));
        }}
      >
        <label className={`${labelClass} grow`}>
          I&apos;m covering ({props.currency})
          <input className={`${inputClass} mt-1`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="500" />
        </label>
        <button className={smallSecondaryButtonClass} disabled={pending || !amount}>
          Cover part of the trip
        </button>
      </form>
      {props.current ? (
        <p className="flex items-center gap-2 text-sm">
          You&apos;re covering {props.current} for everyone else.
          <button type="button" className="text-xs text-muted underline underline-offset-2" onClick={() => run(() => sponsorAction(props.groupId, null))}>
            Stop
          </button>
        </p>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}

export function PayHandlesForm(props: { venmo: string; cashapp: string; paypal: string }) {
  const [h, setH] = useState(props);
  const [status, setStatus] = useState<string | null>(null);
  const { error, pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setStatus(null);
        run(() => payHandlesAction(h), () => setStatus("Saved"));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={labelClass}>
          Venmo username
          <input className={`${inputClass} mt-1`} value={h.venmo} onChange={(e) => setH({ ...h, venmo: e.target.value })} placeholder="@your-name" autoCapitalize="none" />
        </label>
        <label className={labelClass}>
          Cash App $cashtag
          <input className={`${inputClass} mt-1`} value={h.cashapp} onChange={(e) => setH({ ...h, cashapp: e.target.value })} placeholder="$yourname" autoCapitalize="none" />
        </label>
        <label className={labelClass}>
          PayPal.me name
          <input className={`${inputClass} mt-1`} value={h.paypal} onChange={(e) => setH({ ...h, paypal: e.target.value })} placeholder="yourname" autoCapitalize="none" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button className={smallSecondaryButtonClass} disabled={pending}>
          Save how people pay me
        </button>
        {status ? <span role="status" className="text-sm text-muted">{status}</span> : null}
      </div>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </form>
  );
}

export function SplitwisePush({ groupId }: { groupId: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const { error, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={smallButtonClass}
        disabled={pending}
        onClick={() =>
          run(() => splitwisePushAction(groupId), (r) => {
            const p = r.push!;
            const waiting = [...new Set(p.skipped.flatMap((s) => s.waitingOn))].filter((n) => !p.notAdded.includes(n));
            const parts = [`Sent ${p.pushed} to Splitwise.`];
            const waitingCount = p.skipped.filter((x) => x.waitingOn.some((n) => waiting.includes(n))).length;
            if (waiting.length) parts.push(`${waitingCount} waiting until ${waiting.join(", ")} connect${waiting.length === 1 ? "s" : ""}.`);
            if (p.notAdded.length)
              parts.push(`Splitwise wouldn't add ${p.notAdded.join(", ")} to the group, so costs that include them weren't sent. They can add you as a friend on Splitwise, then send again.`);
            setMsg(parts.join(" "));
          })
        }
      >
        {pending ? "Sending..." : "Send costs to Splitwise"}
      </button>
      {msg ? <p role="status" className="text-sm">{msg}</p> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </div>
  );
}
