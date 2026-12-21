import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { safeNext } from "@/lib/auth/paths";
import { getActor } from "@/lib/auth/session";
import { SignInForm } from "@/app/sign-in/sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <Page>
      <Header signedIn={false} />
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <Muted>Enter your email and we&apos;ll send you a code. No password needed.</Muted>
      <Suspense fallback={null}>
        <Form searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : "/");
  if (await getActor()) redirect(next);
  return <SignInForm next={next} existingOnly={params.existing === "1"} />;
}
