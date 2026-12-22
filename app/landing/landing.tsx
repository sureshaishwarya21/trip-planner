import Link from "next/link";
import { Logo } from "@/components/logo";
import { APP_NAME } from "@/lib/config";

/**
 * The signed-out home page: logo, headline, Try it now and the sign-in link.
 * Try it now opens the real planner as a guest (/try) once guest mode is on;
 * before that it goes to sign-in.
 */
export function Landing({ tryHref }: { tryHref: string }) {
  return (
    <div className="landing flex min-h-dvh flex-col items-center px-5 pb-6 pt-6">
      <main className="flex w-full max-w-[980px] flex-1 flex-col items-center justify-center text-center">
        <div className="w-[min(320px,68vw)] [&_img]:h-auto [&_img]:w-full">
          <Logo height={82} />
        </div>
        <h1 className="mt-12 font-display text-[clamp(40px,6.6vw,80px)] font-bold leading-[1.02] tracking-[-0.03em] text-heading [text-wrap:balance]">
          {APP_NAME} gets the trip out of the groupchat
        </h1>
        <Link
          href={tryHref}
          prefetch={false}
          className="mt-11 inline-flex min-h-[60px] items-center rounded-2xl bg-primary px-9 text-xl font-semibold text-on-primary transition-colors hover:bg-heading"
        >
          Try it now
        </Link>
      </main>
      <p className="mt-10 text-sm">
        <Link href="/sign-in" prefetch={false} className="inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-ink">
          Already planning a trip? Sign in
        </Link>
      </p>
    </div>
  );
}
