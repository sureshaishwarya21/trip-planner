"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { selectClass } from "@/components/ui";

const TABS = [
  { href: "", label: "Overview" },
  { href: "/questions", label: "Trip questions" },
  { href: "/dates", label: "Dates" },
  { href: "/flights", label: "Flights" },
] as const;

/** Tabs across the top on phones, a side menu from lg up (design boards: menu stacks above content under 760px). */
export function DashboardNav({ groupId, trips, backToTexts, appName }: { groupId: string; trips: { id: string; name: string }[]; backToTexts: string | null; appName: string }) {
  const path = usePathname();
  const router = useRouter();
  const base = `/dashboard/${groupId}`;
  return (
    <nav aria-label="Dashboard" className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
      {trips.length > 1 ? (
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Trip
          <select className={selectClass} value={groupId} onChange={(e) => router.push(`/dashboard/${e.target.value}`)}>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <ul className="-mx-1 flex gap-1 overflow-x-auto lg:mx-0 lg:flex-col">
        {TABS.map((t) => {
          const href = `${base}${t.href}`;
          const active = path === href;
          return (
            <li key={t.label} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full px-4 text-sm font-medium lg:rounded-xl ${active ? "bg-primary text-on-primary" : "text-ink hover:bg-surface-2"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm lg:flex-col">
        {backToTexts ? (
          <a href={backToTexts} className="text-primary underline underline-offset-4">
            Back to texts
          </a>
        ) : null}
        <Link href="/chat" className="text-primary underline underline-offset-4">
          Chat with {appName}
        </Link>
      </div>
    </nav>
  );
}
