import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">Feature intel</p>
      <h1 className="mt-4 font-display text-5xl leading-tight">
        Know what shipped.
        <br />
        Know what is next.
      </h1>
      <p className="mt-6 max-w-xl text-lg text-ink-muted">
        Wheel pulls released work from GitHub and pipeline work from Jira, then turns it into a
        dashboard and Slack briefing you can use in demos and roadmap conversations.
      </p>
      <div className="mt-10 flex gap-4">
        <Link
          href="/login"
          className="rounded-md bg-ink px-5 py-2.5 text-sm font-medium text-white no-underline hover:bg-stone-800"
        >
          Sign in
        </Link>
        <a href="/api/health" className="rounded-md px-5 py-2.5 text-sm text-ink-muted no-underline">
          System status
        </a>
      </div>
    </main>
  );
}
