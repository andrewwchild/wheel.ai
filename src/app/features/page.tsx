import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "@/db";
import { features } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";
import { ContentActions } from "@/components/content-actions";
import { AudienceBadge, StatusBadge } from "@/components/status-badge";

// Content generation runs an LLM call inline, past the default function timeout.
export const maxDuration = 60;

const statusFilters = [
  { href: "/features", label: "All", status: undefined },
  { href: "/features?status=shipped", label: "Shipped", status: "shipped" },
  { href: "/features?status=in_progress", label: "In flight", status: "in_progress" },
  { href: "/features?status=upcoming", label: "Upcoming", status: "upcoming" },
] as const;

const audienceFilters = [
  { value: "sales", label: "Sales & GTM" },
  { value: "internal", label: "Internal" },
  { value: "all", label: "All work" },
] as const;

function withQuery(path: string, params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const qs = search.toString();
  if (!qs) return path;
  return path.includes("?") ? `${path}&${qs}` : `${path}?${qs}`;
}

export default async function FeaturesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; audience?: string }>;
}) {
  const session = await requireSession();
  const { q, status, audience: audienceParam } = await searchParams;
  const audience = audienceParam === "internal" || audienceParam === "all" ? audienceParam : "sales";
  const db = getDb();

  const conditions = [eq(features.workspaceId, session.workspaceId)];
  if (status === "shipped" || status === "in_progress" || status === "upcoming") {
    conditions.push(eq(features.status, status));
  }
  if (audience !== "all") {
    conditions.push(eq(features.audience, audience));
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

  const extra = { q, audience: audience === "sales" ? undefined : audience };

  return (
    <AppShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">Features</h1>
          <p className="mt-2 text-ink-muted">
            Northloop-style intel: sales-facing work is the default. Open a feature to generate an
            FAQ or sales one-pager so AEs do not wait on eng or PMM.
          </p>
        </div>
        <form className="flex gap-2">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          {audience !== "sales" ? <input type="hidden" name="audience" value={audience} /> : null}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search"
            className="w-64 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </form>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {audienceFilters.map((filter) => {
          const active = audience === filter.value;
          return (
            <Link
              key={filter.value}
              href={withQuery("/features", {
                status,
                q,
                audience: filter.value === "sales" ? undefined : filter.value,
              })}
              className={`rounded-full px-3 py-1 text-sm no-underline ${
                active ? "bg-ink text-white" : "bg-white text-ink-muted ring-1 ring-stone-200"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {statusFilters.map((filter) => {
          const active = (status ?? "") === (filter.status ?? "");
          return (
            <Link
              key={filter.label}
              href={withQuery(filter.href, extra)}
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
            No features in this segment. Seed the Northloop demo or connect GitHub and Jira.
          </p>
        ) : (
          rows.map((feature) => (
            <article
              key={feature.id}
              className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-medium">
                    <Link href={`/features/${feature.id}`} className="no-underline hover:underline">
                      {feature.title}
                    </Link>
                  </h2>
                  <StatusBadge status={feature.status} />
                  <AudienceBadge audience={feature.audience} />
                  <span className="text-xs uppercase tracking-wide text-ink-muted">{feature.source}</span>
                </div>
                {feature.summary ? (
                  <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{feature.summary}</p>
                ) : null}
                {feature.talkingPoints ? (
                  <p className="mt-2 text-sm text-ink">{feature.talkingPoints}</p>
                ) : null}
                <div className="mt-3">
                  <ContentActions featureId={feature.id} />
                </div>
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
