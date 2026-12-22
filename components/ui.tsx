import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/** Trailhead primitives (see app/globals.css for the color tokens). */

export const inputClass =
  "w-full rounded-xl border border-line bg-surface px-4 py-3 text-base text-ink placeholder:text-muted/70 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

/** A native select with a visible chevron (QA finding 19). */
export const selectClass = `${inputClass} appearance-none bg-[length:1rem] bg-[right_1rem_center] bg-no-repeat pr-10 bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%2352615A'%3E%3Cpath d='M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z'/%3E%3C/svg%3E")]`;

export const labelClass = "block text-sm font-medium";

export const buttonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-5 py-3 text-base font-semibold text-on-primary transition hover:brightness-110 disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-full border border-line bg-surface px-5 py-3 text-base font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-50";

/** A small pill button for inline actions (approve, decline). */
export const smallButtonClass =
  "inline-flex min-h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50";
export const smallSecondaryButtonClass =
  "inline-flex min-h-9 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold text-ink disabled:opacity-50";

const WIDTH = {
  /** Forms and short pages: one phone-width column, a little wider on desktop. */
  narrow: "max-w-md md:max-w-xl",
  /** Pages with more to show: room for two or three columns on desktop. */
  wide: "max-w-md md:max-w-3xl lg:max-w-6xl",
} as const;

export function Page({ children, width = "narrow" }: { children: ReactNode; width?: keyof typeof WIDTH }) {
  return (
    <>
      <main className={`mx-auto flex w-full ${WIDTH[width]} flex-1 flex-col gap-6 px-5 py-8 md:px-8 md:py-10`}>{children}</main>
      <SiteFooter />
    </>
  );
}

/** Small links at the foot of every page (Google requires them for the calendar app). */
export function SiteFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-md justify-center gap-5 px-5 pb-6 text-xs text-muted md:max-w-xl">
      <Link href="/privacy" prefetch={false} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
        Privacy
      </Link>
      <Link href="/terms" prefetch={false} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
        Terms
      </Link>
    </footer>
  );
}

export function Card({ children, className = "", label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={`rounded-[20px] border border-line bg-surface p-5 md:p-6 ${className}`}>
      {children}
    </section>
  );
}

export function ButtonLink(props: ComponentProps<typeof Link> & { variant?: "primary" | "secondary" }) {
  const { variant = "primary", className = "", ...rest } = props;
  return <Link {...rest} className={`${variant === "primary" ? buttonClass : secondaryButtonClass} ${className}`} />;
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-6 text-muted">{children}</p>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-danger">
      {children}
    </p>
  );
}

export function PageTitle({ children, eyebrow }: { children: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {eyebrow ? <div className="text-sm text-muted">{eyebrow}</div> : null}
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{children}</h1>
    </div>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" }) {
  const cls = tone === "good" ? "bg-good-bg text-ink" : tone === "warn" ? "bg-warn-bg text-warn" : "bg-surface-2 text-muted";
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}
