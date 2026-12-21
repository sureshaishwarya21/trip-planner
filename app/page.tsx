import { Suspense } from "react";
import Link from "next/link";
import { Header } from "@/components/header";
import { ButtonLink, Card, Muted, Page } from "@/components/ui";
import { APP_NAME } from "@/lib/config";
import { getActor } from "@/lib/auth/session";
import { listMyGroups } from "@/lib/core/groups";
import { CreateGroupForm } from "@/app/groups/create-group-form";

export default function Home() {
  return (
    <Suspense fallback={<Page>{null}</Page>}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const actor = await getActor();
  if (!actor) {
    return (
      <Page>
        <Header signedIn={false} />
        <div className="flex flex-1 flex-col justify-center gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
          <Muted>
            Plan a group trip with your friends: everyone fills one profile, and the whole group sees the plan in one
            place.
          </Muted>
          <ButtonLink href="/sign-in">Sign in</ButtonLink>
        </div>
      </Page>
    );
  }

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
              <Link href={`/groups/${g.id}`} className="block rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
                <span className="font-medium">{g.name}</span>
                {g.role === "organizer" ? <span className="ml-2 text-sm text-zinc-500">Organizer</span> : null}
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
