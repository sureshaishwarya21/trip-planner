import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { ButtonLink, ErrorText, Muted, Page, buttonClass } from "@/components/ui";
import { peekLinkToken } from "@/lib/auth/link-tokens";
import { continueWithLink } from "@/app/l/[token]/actions";

export const metadata: Metadata = { title: "Continue", robots: { index: false } };

/**
 * Opening the link only shows a button. Chat apps fetch links to draw
 * previews, so signing in on page load would use the link up.
 */
export default function LinkPage(props: PageProps<"/l/[token]">) {
  return (
    <Page>
      <Header signedIn={false} />
      <Suspense fallback={null}>
        <Continue {...props} />
      </Suspense>
    </Page>
  );
}

async function Continue({ params, searchParams }: PageProps<"/l/[token]">) {
  const { token } = await params;
  const { expired } = await searchParams;
  const live = expired ? null : await peekLinkToken(token);

  if (!live) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">This link has expired</h1>
        <ErrorText>Sign-in links work once and only for 30 minutes.</ErrorText>
        <Muted>Send /link to the bot for a fresh one, or sign in with your email.</Muted>
        <ButtonLink href="/sign-in">Sign in with email</ButtonLink>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <form action={continueWithLink}>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className={buttonClass}>
          Continue as {live.displayName}
        </button>
      </form>
    </>
  );
}
