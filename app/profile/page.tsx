import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getMyProfile } from "@/lib/core/profiles";
import { safeNext } from "@/lib/auth/paths";
import { ProfileForm } from "@/app/profile/profile-form";

export const metadata: Metadata = { title: "Your profile" };

export default function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Profile searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Profile({ searchParams }: { searchParams: PageProps<"/profile">["searchParams"] }) {
  const params = await searchParams;
  const actor = await requireActor("/profile");
  const profile = await getMyProfile(actor);
  const next = typeof params.next === "string" ? safeNext(params.next) : null;
  return <ProfileForm initial={profile} next={next} welcome={params.welcome === "1"} />;
}
