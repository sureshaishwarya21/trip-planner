import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { ChatWindow } from "@/app/chat/chat-window";
import { APP_NAME, guestModeOn } from "@/lib/config";

export const metadata: Metadata = { title: "Try it", robots: { index: false } };

/** The real planner, as a guest: no account, nothing sent to anyone (docs/specs/guest-planner.md). */
export default function TryPage() {
  return (
    <Page>
      <Header signedIn={false} />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <GuestChat />
      </Suspense>
      <p className="text-sm text-muted">
        Already planning a trip?{" "}
        <Link href="/sign-in" className="underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </Page>
  );
}

async function GuestChat() {
  // Checked per request: guest mode turns on by date, so it can't be decided at build time.
  await connection();
  if (!guestModeOn()) redirect("/sign-in");
  return <ChatWindow appName={APP_NAME} groupId={null} guest />;
}
