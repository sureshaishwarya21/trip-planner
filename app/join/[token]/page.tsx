import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, ErrorText, Muted, Page, buttonClass } from "@/components/ui";
import { getActor } from "@/lib/auth/session";
import { previewInvite } from "@/lib/core/groups";
import { joinGroupAction } from "@/app/groups/actions";
import { signInPath } from "@/lib/auth/paths";

export const metadata: Metadata = { title: "Join a group", robots: { index: false } };

export default function JoinPage(props: PageProps<"/join/[token]">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={null}>
        <Join {...props} />
      </Suspense>
    </Page>
  );
}

async function Join({ params, searchParams }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const { error } = await searchParams;
  const actor = await getActor();
  if (!actor) redirect(signInPath(`/join/${token}`));

  const invite = await previewInvite(actor, token);
  if (!invite) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">This invite link doesn&apos;t work</h1>
        <Muted>Ask your organizer for the current link.</Muted>
        <ButtonLink href="/">Go home</ButtonLink>
      </>
    );
  }
  if (invite.alreadyMember) redirect(`/groups/${invite.groupId}`);
  if (invite.removed) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">You can&apos;t join this group</h1>
        <Muted>An organizer removed you from {invite.groupName}. Ask them to add you back.</Muted>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Join {invite.groupName}</h1>
      <Muted>You&apos;ll see the group&apos;s trip, and you&apos;ll fill in one profile the whole group can use.</Muted>
      {error ? <ErrorText>Couldn&apos;t join. Try again, or ask your organizer for a new link.</ErrorText> : null}
      <form action={joinGroupAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className={buttonClass}>
          Join the group
        </button>
      </form>
    </>
  );
}
