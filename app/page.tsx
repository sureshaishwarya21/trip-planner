import { APP_NAME } from "@/lib/config";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="text-base leading-7 text-zinc-600 dark:text-zinc-400">
        Plan a group trip with your friends: everyone fills one profile, and
        the whole group sees the plan in one place.
      </p>
      <p className="text-sm text-zinc-500">Sign-in is coming soon.</p>
    </main>
  );
}
