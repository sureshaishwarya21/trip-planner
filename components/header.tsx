import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import { signOut } from "@/app/sign-in/actions";

export function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="flex items-center justify-between">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        {APP_NAME}
      </Link>
      {signedIn ? (
        <form action={signOut}>
          <button type="submit" className="text-sm text-zinc-600 underline-offset-4 hover:underline dark:text-zinc-400">
            Sign out
          </button>
        </form>
      ) : null}
    </header>
  );
}
