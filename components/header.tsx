import Link from "next/link";
import { Logo } from "@/components/logo";
import { signOut } from "@/app/sign-in/actions";

export function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <Link href="/" aria-label="Home" className="-m-1 rounded-lg p-1">
        <Logo height={30} />
      </Link>
      {signedIn ? (
        <nav aria-label="Account" className="flex items-center gap-5 text-sm">
          <Link href="/profile" className="text-muted underline-offset-4 hover:underline">
            Profile
          </Link>
          <form action={signOut}>
            <button type="submit" className="text-muted underline-offset-4 hover:underline">
              Sign out
            </button>
          </form>
        </nav>
      ) : null}
    </header>
  );
}
