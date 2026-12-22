import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, ErrorText, Muted, Page, buttonClass } from "@/components/ui";
import { getActor } from "@/lib/auth/session";
import { previewInvite } from "@/lib/core/groups";
import { isMyProfileComplete } from "@/lib/core/profiles";
import { joinGroupAction } from "@/app/groups/actions";
import { signInPath } from "@/lib/auth/paths";
import { APP_NAME } from "@/lib/config";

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
  if (invite.alreadyMember) {
    // Approved after asking: new members go to the profile first, like a direct join.
    const next = `/groups/${invite.groupId}`;
    redirect((await isMyProfileComplete(actor)) ? next : `/profile?welcome=1&next=${encodeURIComponent(next)}`);
  }
  if (invite.requested) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Request sent</h1>
        <Muted>An organizer of {invite.groupName} will check it. Once they approve you, this link takes you to the trip.</Muted>
      </>
    );
  }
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
      <Muted>An organizer approves new people before they see the trip. If you&apos;re on the trip&apos;s list, text {APP_NAME} from the link in your group chat instead and you&apos;re in right away.</Muted>
      {error ? <ErrorText>Couldn&apos;t join. Try again, or ask your organizer for a new link.</ErrorText> : null}
      <form action={joinGroupAction}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className={buttonClass}>
          Ask to join
        </button>
      </form>
    </>
  );
}
