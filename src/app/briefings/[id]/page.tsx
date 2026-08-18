import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { briefings, type BriefingItem } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";

function Section({ title, items }: { title: string; items: BriefingItem[] }) {
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">None this period.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {items.map((item) => (
            <li key={`${item.title}-${item.url ?? ""}`} className="border-l-2 border-accent pl-4">
              <p className="font-medium">{item.title}</p>
              <p className="mt-1 text-sm text-ink-muted">
                {item.talkingPoint}
                {item.whyItMatters ? ` ${item.whyItMatters}` : ""}
              </p>
              {item.url ? (
                <a href={item.url} className="mt-1 inline-block text-sm text-accent" target="_blank" rel="noreferrer">
                  Source
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function BriefingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const db = getDb();
  const briefing = await db.query.briefings.findFirst({
    where: and(eq(briefings.id, id), eq(briefings.workspaceId, session.workspaceId)),
  });
  if (!briefing) notFound();

  return (
    <AppShell>
      <Link href="/briefings" className="text-sm text-ink-muted no-underline hover:text-ink">
        All briefings
      </Link>
      <h1 className="mt-4 font-display text-4xl">{briefing.title}</h1>
      <p className="mt-2 text-ink-muted">
        {briefing.periodStart.toLocaleDateString()} – {briefing.periodEnd.toLocaleDateString()}
      </p>
      <p className="mt-6 max-w-3xl text-lg">{briefing.payload.intro}</p>
      <Section title="Demo-ready (shipped)" items={briefing.payload.shipped} />
      <Section title="In flight" items={briefing.payload.inProgress} />
      <Section title="Coming soon" items={briefing.payload.upcoming} />
    </AppShell>
  );
}
