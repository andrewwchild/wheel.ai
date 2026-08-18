import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
      <h1 className="font-display text-4xl">Not found</h1>
      <p className="mt-3 text-ink-muted">That page is not in this workspace.</p>
      <Link href="/features" className="mt-6 text-accent">
        Back to features
      </Link>
    </main>
  );
}
