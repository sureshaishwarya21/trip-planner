import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page, buttonClass, secondaryButtonClass } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Set up by text", robots: { index: false } };

/**
 * The intro's link when iMessage is set up. An https page, because iMessage
 * reliably makes those tappable; its button opens Messages with a first text
 * to the app ready to send. The web invite is the fallback.
 */
export default function TextPage(props: PageProps<"/text/[token]">) {
  return (
    <Page>
      <Header signedIn={false} />
      <Suspense fallback={null}>
        <TextLink {...props} />
      </Suspense>
    </Page>
  );
}

async function TextLink({ params }: PageProps<"/text/[token]">) {
  const { token } = await params;
  const number = process.env.MESSAGING_FROM_NUMBER ?? "";
  const safeToken = /^[A-Za-z0-9_-]{8,128}$/.test(token) ? token : null;
  // The code tells the app which trip this is; joining also needs the number on that trip's list.
  const body = encodeURIComponent(`Hi ${APP_NAME}, set me up.${safeToken ? ` Code ${safeToken}` : ""}`);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Set yourself up with {APP_NAME}</h1>
      <Muted>Tap below to text {APP_NAME}. It asks a few quick questions, then sends you a secure page for anything private.</Muted>
      {number ? (
        <a className={buttonClass} href={`sms:${number}&body=${body}`}>
          Text {APP_NAME}
        </a>
      ) : null}
      {safeToken ? (
        <a className={secondaryButtonClass} href={`/join/${safeToken}`}>
          Set up on the web instead
        </a>
      ) : null}
    </>
  );
}
