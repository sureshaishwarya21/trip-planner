import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Header } from "@/components/header";
import { ButtonLink, Card, Muted, Page } from "@/components/ui";
import { Landing } from "@/app/landing/landing";
import { APP_NAME, guestModeOn } from "@/lib/config";
import { getActor } from "@/lib/auth/session";
import { listMyGroups } from "@/lib/core/groups";
import { CreateGroupForm } from "@/app/groups/create-group-form";

export const metadata: Metadata = {
  title: { absolute: APP_NAME },
  description: `${APP_NAME} plans your group trip by text, so nobody has to chase the group chat for dates, budgets and who's in.`,
};

export default function Home() {
  return (
    <Suspense fallback={<Page>{null}</Page>}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const actor = await getActor();
  // Signed out: the landing page. Signed in: unchanged.
  if (!actor) return <Landing tryHref={guestModeOn() ? "/try" : "/sign-in"} />;

  const groups = await listMyGroups(actor);
  return (
    <Page>
      <Header signedIn />
      <h1 className="text-2xl font-semibold tracking-tight">Your groups</h1>
      {groups.length === 0 ? (
        <Muted>You&apos;re not in a group yet. Open the invite link your organizer sent, or start a group below.</Muted>
      ) : (
        <ul className="flex flex-col gap-3">
          {groups.map((g) => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="block rounded-[20px] border border-line p-4">
                <span className="font-medium">{g.name}</span>
                {g.role === "organizer" ? <span className="ml-2 text-sm text-muted">Organizer</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ButtonLink href="/chat">Chat with {APP_NAME}</ButtonLink>
      <ButtonLink href="/profile" variant="secondary">
        Your profile
      </ButtonLink>
      <Card>
        <h2 className="mb-3 font-medium">Start a group</h2>
        <CreateGroupForm />
      </Card>
    </Page>
  );
}
