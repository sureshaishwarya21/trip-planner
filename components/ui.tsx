import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const inputClass =
  "w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

export const labelClass = "block text-sm font-medium";

export const buttonClass =
  "inline-flex w-full items-center justify-center rounded-xl bg-zinc-900 px-4 py-3 text-base font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900";

export const secondaryButtonClass =
  "inline-flex w-full items-center justify-center rounded-xl border border-zinc-300 px-4 py-3 text-base font-medium text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-100";

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8">{children}</main>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800 ${className}`}>{children}</section>
  );
}

export function ButtonLink(props: ComponentProps<typeof Link> & { variant?: "primary" | "secondary" }) {
  const { variant = "primary", className = "", ...rest } = props;
  return <Link {...rest} className={`${variant === "primary" ? buttonClass : secondaryButtonClass} ${className}`} />;
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">{children}</p>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  );
}
