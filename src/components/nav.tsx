import Link from "next/link";
import { signOut } from "@/lib/auth";

const links = [
  { href: "/features", label: "Features" },
  { href: "/briefings", label: "Briefings" },
  { href: "/content", label: "Content" },
  { href: "/settings", label: "Settings" },
] as const;

export function Nav({
  email,
  workspaceName,
}: {
  email?: string | null;
  workspaceName?: string | null;
}) {
  return (
    <header className="border-b border-stone-200 bg-paper-raised">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
        <div className="flex items-baseline gap-6">
          <Link href="/features" className="font-display text-xl tracking-tight no-underline">
            Wheel
          </Link>
          <nav className="flex gap-4 text-sm text-ink-muted">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="no-underline hover:text-ink">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-4 text-sm text-ink-muted">
          <span className="hidden sm:inline">{workspaceName}</span>
          <span className="hidden md:inline">{email}</span>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className="text-ink hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
