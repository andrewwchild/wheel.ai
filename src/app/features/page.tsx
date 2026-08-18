import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "@/db";
import { features } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";

const filters = [
  { href: "/features", label: "All", status: undefined },
  { href: "/features?status=shipped", label: "Shipped", status: "shipped" },
  { href: "/features?status=in_progress", label: "In flight", status: "in_progress" },
  { href: "/features?status=upcoming", label: "Upcoming", status: "upcoming" },
] as const;

export default async function FeaturesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const session = await requireSession();
  const { q, status } = await searchParams;
  const db = getDb();

  const conditions = [eq(features.workspaceId, session.workspaceId)];
  if (status === "shipped" || status === "in_progress" || status === "upcoming") {
    conditions.push(eq(features.status, status));
  }
  if (q?.trim()) {
    const query = `%${q.trim()}%`;
    conditions.push(or(ilike(features.title, query), ilike(features.summary, query))!);
  }

  const rows = await db.query.features.findMany({
    where: and(...conditions),
    orderBy: [desc(features.shippedAt), desc(features.updatedAt)],
    limit: 200,
  });

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">Features</h1>
          <p className="mt-2 text-ink-muted">Shipped work and pipeline items, normalized across sources.</p>
        </div>
        <form className="flex gap-2">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search"
            className="w-64 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </form>
      </div>

      <div className="mt-6 flex gap-2">
        {filters.map((filter) => {
          const active = (status ?? "") === (filter.status ?? "");
          return (
            <Link
              key={filter.label}
              href={
                q
                  ? `${filter.href}${filter.href.includes("?") ? "&" : "?"}q=${encodeURIComponent(q)}`
                  : filter.href
              }
              className={`rounded-full px-3 py-1 text-sm no-underline ${
                active ? "bg-ink text-white" : "bg-white text-ink-muted ring-1 ring-stone-200"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-8 divide-y divide-stone-200 border-y border-stone-200 bg-paper-raised">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-sm text-ink-muted">
            No features yet. Connect GitHub and Jira in Settings, then run a sync.
          </p>
        ) : (
          rows.map((feature) => (
            <article key={feature.id} className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-medium">{feature.title}</h2>
                  <StatusBadge status={feature.status} />
                  <span className="text-xs uppercase tracking-wide text-ink-muted">{feature.source}</span>
                </div>
                {feature.summary ? (
                  <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{feature.summary}</p>
                ) : null}
              </div>
              <div className="shrink-0 text-right text-sm">
                {feature.shippedAt ? (
                  <p className="text-ink-muted">{feature.shippedAt.toLocaleDateString()}</p>
                ) : null}
                {feature.sourceUrl ? (
                  <a href={feature.sourceUrl} className="text-accent hover:underline" target="_blank" rel="noreferrer">
                    Open source
                  </a>
                ) : null}
              </div>
            </article>
          ))
        )}
      </div>
    </AppShell>
  );
}
