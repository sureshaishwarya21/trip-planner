import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, ErrorText, Muted, Page, buttonClass } from "@/components/ui";
import { confirmEmailLink } from "@/app/sign-in/actions";

export const metadata: Metadata = { title: "Sign in" };

export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <Page>
      <Header signedIn={false} />
      <Suspense fallback={null}>
        <Confirm searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Confirm({ searchParams }: { searchParams: PageProps<"/auth/confirm">["searchParams"] }) {
  const params = await searchParams;
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash : "";
  if (params.error || !tokenHash) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">This link didn&apos;t work</h1>
        <ErrorText>It may have expired or already been used.</ErrorText>
        <ButtonLink href="/sign-in">Get a new code</ButtonLink>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Finish signing in</h1>
      <Muted>Tap the button to sign in on this device.</Muted>
      <form action={confirmEmailLink}>
        <input type="hidden" name="token_hash" value={tokenHash} />
        <button type="submit" className={buttonClass}>
          Sign in
        </button>
      </form>
    </>
  );
}
