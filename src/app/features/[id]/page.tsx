import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents, features } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";
import { ContentActions } from "@/components/content-actions";
import { AudienceBadge, StatusBadge } from "@/components/status-badge";

// Content generation runs an LLM call inline, past the default function timeout.
export const maxDuration = 60;

export default async function FeatureDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const db = getDb();
  const feature = await db.query.features.findFirst({
    where: and(eq(features.id, id), eq(features.workspaceId, session.workspaceId)),
  });
  if (!feature) notFound();

  const docs = await db.query.documents.findMany({
    where: and(eq(documents.featureId, feature.id), eq(documents.workspaceId, session.workspaceId)),
  });
  const faq = docs.find((doc) => doc.kind === "faq");
  const collateral = docs.find((doc) => doc.kind === "collateral");

  return (
    <AppShell>
      <Link href="/features" className="text-sm text-ink-muted no-underline hover:text-ink">
        All features
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <h1 className="font-display text-4xl">{feature.title}</h1>
        <StatusBadge status={feature.status} />
        <AudienceBadge audience={feature.audience} />
      </div>
      <p className="mt-3 max-w-3xl text-ink-muted">
        {feature.summary || "No summary yet."}
      </p>
      {feature.talkingPoints ? (
        <p className="mt-4 max-w-3xl text-ink">{feature.talkingPoints}</p>
      ) : null}
      <p className="mt-2 text-sm text-ink-muted">
        {feature.shippedAt ? `Shipped ${feature.shippedAt.toLocaleDateString()} · ` : ""}
        {feature.source}
        {feature.sourceUrl ? (
          <>
            {" · "}
            <a href={feature.sourceUrl} target="_blank" rel="noreferrer" className="text-accent">
              Open source
            </a>
          </>
        ) : null}
      </p>

      <section className="mt-10 rounded-lg border border-stone-200 bg-paper-raised p-5">
        <h2 className="font-display text-2xl">Take work off eng and PMM</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Generate a help-center FAQ or a sales one-pager from this feature. Copy the markdown into
          Notion, Zendesk, or a deck — no ticket to product marketing required.
        </p>
        <div className="mt-4">
          <ContentActions featureId={feature.id} />
        </div>
        {faq || collateral ? (
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            {faq ? (
              <Link href={`/content/${faq.id}`} className="text-accent">
                View FAQ
              </Link>
            ) : null}
            {collateral ? (
              <Link href={`/content/${collateral.id}`} className="text-accent">
                View sales collateral
              </Link>
            ) : null}
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
