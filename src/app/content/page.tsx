import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";

export default async function ContentPage() {
  const session = await requireSession();
  const db = getDb();
  const rows = await db.query.documents.findMany({
    where: eq(documents.workspaceId, session.workspaceId),
    orderBy: [desc(documents.updatedAt)],
    limit: 100,
    with: { feature: true },
  });

  return (
    <AppShell>
      <h1 className="font-display text-4xl">Content</h1>
      <p className="mt-2 text-ink-muted">
        FAQs and sales one-pagers generated from features, so AEs stay current without waiting on
        eng or product marketing.
      </p>
      <div className="mt-8 divide-y divide-stone-200 border-y border-stone-200 bg-paper-raised">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-sm text-ink-muted">
            Nothing generated yet. Open a feature and create an FAQ or sales collateral.
          </p>
        ) : (
          rows.map((doc) => (
            <Link
              key={doc.id}
              href={`/content/${doc.id}`}
              className="block px-4 py-4 no-underline hover:bg-white"
            >
              <p className="text-xs uppercase tracking-wide text-ink-muted">
                {doc.kind === "faq" ? "FAQ / help article" : "Sales collateral"}
                {doc.feature?.title ? ` · ${doc.feature.title}` : ""}
              </p>
              <h2 className="mt-1 font-medium text-ink">{doc.title}</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Updated {doc.updatedAt.toLocaleDateString()}
              </p>
            </Link>
          ))
        )}
      </div>
    </AppShell>
  );
}
