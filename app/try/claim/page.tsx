import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Card, Muted, Page, PageTitle } from "@/components/ui";
import { getActor } from "@/lib/auth/session";
import { signInPath } from "@/lib/auth/paths";
import { describeDraft, draftHasContent, draftTripName } from "@/lib/guest/draft";
import { currentGuestSession, readGuestContacts } from "@/lib/guest/session";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = { title: "Save your trip", robots: { index: false } };

export default function ClaimPage() {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Claim />
      </Suspense>
    </Page>
  );
}

/** After a guest signs in: review the draft and the list, then save it as a real trip. */
async function Claim() {
  const actor = await getActor();
  if (!actor) redirect(signInPath("/try/claim"));
  const session = await currentGuestSession();
  if (!session || !draftHasContent(session.draft)) redirect("/chat");
  const contacts = await readGuestContacts(session.id);
  const people = (session.draft.people ?? []).map((p) => ({
    name: p.name,
    phone: contacts.people.find((c) => c.name.toLowerCase() === p.name.toLowerCase())?.phone ?? null,
  }));
  const details = describeDraft({ ...session.draft, people: undefined, name: undefined });
  return (
    <>
      <PageTitle eyebrow="Save your trip">{draftTripName(session.draft)}</PageTitle>
      <Card label="Trip" className="flex flex-col gap-2 text-sm">
        <h2 className="font-semibold">What you planned</h2>
        {details.length ? (
          <ul className="flex flex-col gap-1">
            {details.map((d) => (
              <li key={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</li>
            ))}
          </ul>
        ) : (
          <Muted>Just the start of a plan.</Muted>
        )}
      </Card>
      <Card label="Who's coming" className="flex flex-col gap-2 text-sm">
        <h2 className="font-semibold">Who&apos;s coming</h2>
        {people.length ? (
          <ul className="flex flex-col gap-1">
            {people.map((p) => (
              <li key={p.name} className="flex justify-between gap-3">
                <span className="font-medium">{p.name}</span>
                <span className="text-muted">{p.phone ?? "No number yet"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Muted>Nobody added yet. You can add people after saving.</Muted>
        )}
        <Muted>Saving keeps these numbers on your trip&apos;s guest list. Nobody is texted or emailed.</Muted>
      </Card>
      <ClaimForm />
    </>
  );
}
