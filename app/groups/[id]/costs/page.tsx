import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Card, Muted, Page, PageTitle, Pill } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getGroup } from "@/lib/core/groups";
import { getMoneyView, getMyPayHandles } from "@/lib/core/money";
import { formatMinor } from "@/lib/money";
import { splitwiseStatus } from "@/lib/splitwise/sync";
import { AddCost, CoverSomeone, DidYouPay, MarkPaid, PayButtons, PayHandlesForm, RemoveCost, SplitwisePush, Sponsor, UndoPayment } from "@/app/groups/[id]/costs/costs-client";

export const metadata: Metadata = { title: "Costs" };

export default function CostsPage(props: PageProps<"/groups/[id]/costs">) {
  return (
    <Page width="wide">
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Costs {...props} />
      </Suspense>
    </Page>
  );
}

async function Costs({ params, searchParams }: PageProps<"/groups/[id]/costs">) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await requireActor(`/groups/${id}/costs`);
  const group = await getGroup(actor, id);
  if (!group) notFound();
  const view = await getMoneyView(actor, id).catch(() => null);
  if (!view) {
    return (
      <Card>
        <Muted>Costs show up once the group has a trip.</Muted>
      </Card>
    );
  }
  const [handles, sw] = await Promise.all([getMyPayHandles(actor), splitwiseStatus(actor, id)]);
  const me = actor.userId;
  const money = (m: number) => formatMinor(m, view.currency);
  const name = (uid: string) => (uid === me ? "You" : view.people.find((p) => p.userId === uid)?.name ?? "No name yet");
  const myBalance = view.balances.find((b) => b.userId === me);
  const iOwe = view.transfers.filter((t) => t.from === me);
  const owedToMe = view.transfers.filter((t) => t.to === me);
  const others = view.transfers.filter((t) => t.from !== me && t.to !== me);
  const myCovers = view.covers.filter((c) => c.payerId === me).map((c) => c.coveredId);
  const coveredBy = view.covers.find((c) => c.coveredId === me);
  const mySponsor = view.sponsorships.find((s) => s.sponsorId === me);
  const swNote = typeof sp.splitwise === "string" ? sp.splitwise : null;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow={<Link href={`/groups/${id}`} className="underline underline-offset-4">{group.name}</Link>}>Costs</PageTitle>

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card label="Your balance" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Your balance</h2>
            {coveredBy ? <Muted>{name(coveredBy.payerId)} is covering your share.</Muted> : null}
            {!iOwe.length && !owedToMe.length ? <p className="text-sm">You&apos;re all square.</p> : null}
            {view.didYouPay
              .filter((d) => iOwe.some((t) => t.to === d.to))
              .map((d) => (
                <DidYouPay key={d.to} groupId={id} to={d.to} question={`Did you pay ${name(d.to)} ${money(d.amountMinor)}?`} />
              ))}
            <ul className="flex flex-col gap-3">
              {iOwe.map((t) => (
                <li key={t.to} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
                  <p className="font-medium">
                    You owe {name(t.to)} {money(t.amountMinor)}
                  </p>
                  {t.links.length ? (
                    view.didYouPay.some((d) => d.to === t.to) ? null : <PayButtons groupId={id} to={t.to} toName={name(t.to)} amountMinor={t.amountMinor} amountLabel={money(t.amountMinor)} links={t.links} />
                  ) : (
                    <Muted>{name(t.to)} hasn&apos;t added Venmo, Cash App or PayPal yet. Pay them however you like, then mark it paid.</Muted>
                  )}
                  <div>
                    <MarkPaid groupId={id} from={me} to={t.to} amountMinor={t.amountMinor} label={`Mark paid: you to ${name(t.to)}`} />
                  </div>
                </li>
              ))}
              {owedToMe.map((t) => (
                <li key={t.from} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line p-3">
                  <p className="font-medium">
                    {name(t.from)} owes you {money(t.amountMinor)}
                  </p>
                  <MarkPaid groupId={id} from={t.from} to={me} amountMinor={t.amountMinor} label={`Mark paid: ${name(t.from)} to you`} />
                </li>
              ))}
            </ul>
            {myBalance ? (
              <p className="text-xs text-muted">
                Your share {money(myBalance.owesMinor)} · you paid {money(myBalance.paidMinor)}
              </p>
            ) : null}
          </Card>

          <Card label="Add a cost" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Add a cost</h2>
            <AddCost groupId={id} people={view.people} me={me} organizer={view.organizer} currency={view.currency} />
          </Card>

          <Card label="All costs" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">All costs</h2>
              <p className="text-sm text-muted">Total {money(view.totalMinor)}</p>
            </div>
            {view.expenses.length ? (
              <ul className="flex flex-col divide-y divide-line text-sm">
                {[...view.expenses].reverse().map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{e.description}</span>
                      <span className="text-muted">
                        {" "}
                        · {name(e.paidBy)} paid · split {e.shares.length} way{e.shares.length === 1 ? "" : "s"}
                        {e.splitwiseExpenseId ? " · in Splitwise" : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-medium">{money(e.amountMinor)}</span>
                      {view.organizer || e.createdBy === me ? <RemoveCost id={e.id} label={e.description} /> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>No costs yet. Add the stay, groceries, gas, anything shared.</Muted>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card label="Who pays whom" className="flex flex-col gap-3">
            <h2 className="font-semibold">Who pays whom</h2>
            {view.transfers.length ? (
              <ul className="flex flex-col gap-2 text-sm">
                {[...iOwe, ...owedToMe, ...others].map((t) => (
                  <li key={`${t.from}-${t.to}`} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {name(t.from)} → {name(t.to)} <span className="font-medium">{money(t.amountMinor)}</span>
                    </span>
                    {view.organizer && t.from !== me && t.to !== me ? <MarkPaid groupId={id} from={t.from} to={t.to} amountMinor={t.amountMinor} label={`Mark paid: ${name(t.from)} to ${name(t.to)}`} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>Everyone&apos;s square.</Muted>
            )}
            {view.payments.length ? (
              <>
                <h3 className="pt-2 text-sm font-medium">Paid</h3>
                <ul className="flex flex-col gap-1 text-sm">
                  {[...view.payments].reverse().map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {name(p.from)} paid {name(p.to)} {money(p.amountMinor)}
                        <span className="text-muted"> · marked by {p.markedBy ? name(p.markedBy).replace(/^You$/, "you") : "someone"}</span>
                      </span>
                      {view.organizer || p.markedBy === me || p.to === me ? <UndoPayment id={p.id} label={`Undo: ${name(p.from)} paid ${name(p.to)}`} /> : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>

          <Card label="How people pay you" className="flex flex-col gap-3">
            <h2 className="font-semibold">How people pay you</h2>
            <Muted>Usernames only. People who owe you get a link that opens their app with the amount filled in. No money goes through this app.</Muted>
            <PayHandlesForm venmo={handles.venmo ?? ""} cashapp={handles.cashapp ?? ""} paypal={handles.paypal ?? ""} />
          </Card>

          <Card label="Covering others" className="flex flex-col gap-4">
            <h2 className="font-semibold">Covering others</h2>
            <CoverSomeone groupId={id} people={view.people} me={me} coveringIds={myCovers} />
            <Sponsor groupId={id} currency={view.currency} current={mySponsor ? money(mySponsor.amountMinor) : null} />
          </Card>

          {sw.mode !== "off" ? (
            <Card label="Splitwise" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Splitwise</h2>
                {sw.mode === "fake" ? <Pill>Test mode</Pill> : null}
              </div>
              {swNote === "connected" ? <p role="status" className="text-sm">Splitwise connected.</p> : null}
              {swNote === "failed" ? <p className="text-sm text-danger">Couldn&apos;t connect Splitwise. Try again.</p> : null}
              {sw.meConnected ? (
                <Muted>Your Splitwise account is connected.</Muted>
              ) : (
                <a className="self-start font-medium text-primary underline underline-offset-4" href={`/api/splitwise/start?next=${encodeURIComponent(`/groups/${id}/costs`)}`}>
                  Connect your Splitwise
                </a>
              )}
              <p className="text-sm text-muted">
                {sw.connected.length} of {sw.connected.length + sw.notConnected.length} connected
                {sw.notConnected.length && sw.notConnected.length <= 6 ? `: waiting on ${sw.notConnected.map(name).join(", ")}` : ""}.
              </p>
              {view.organizer && sw.meConnected ? <SplitwisePush groupId={id} /> : null}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
