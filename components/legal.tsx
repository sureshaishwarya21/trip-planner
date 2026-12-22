import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { Page } from "@/components/ui";
import { APP_NAME } from "@/lib/config";

/** The contact address shown on /privacy and /terms (CONTACT_EMAIL; the Gmail account that sends sign-in codes). */
export function contactEmail(): string {
  return process.env.CONTACT_EMAIL?.trim() ?? "";
}

/** The contact line: a mailto link, or, before CONTACT_EMAIL is set, the sign-in email to reply to. */
export function Contact() {
  const email = contactEmail();
  return email ? (
    <a href={`mailto:${email}`} className="font-medium text-primary underline underline-offset-4">
      {email}
    </a>
  ) : (
    <>the address your {APP_NAME} sign-in codes come from</>
  );
}

/** Shared layout for the plain legal pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <Page>
      <Header signedIn={false} />
      <article className="flex flex-col gap-6 text-base leading-7 [&_h2]:mt-2 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-heading [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-2">
        <header className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-bold tracking-tight text-heading">{title}</h1>
          <p className="text-sm text-muted">Last updated {updated}</p>
        </header>
        {children}
      </article>
    </Page>
  );
}
