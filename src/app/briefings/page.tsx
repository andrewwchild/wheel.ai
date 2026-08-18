import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { briefings } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";

export default async function BriefingsPage() {
  const session = await requireSession();
  const db = getDb();
  const rows = await db.query.briefings.findMany({
    where: eq(briefings.workspaceId, session.workspaceId),
    orderBy: [desc(briefings.createdAt)],
    limit: 50,
  });

  return (
    <AppShell>
      <h1 className="font-display text-4xl">Briefings</h1>
      <p className="mt-2 text-ink-muted">
        Weekly demo and roadmap notes. Generate one from Settings, or let the Monday job post to Slack.
      </p>
      <div className="mt-8 divide-y divide-stone-200 border-y border-stone-200 bg-paper-raised">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-sm text-ink-muted">No briefings yet.</p>
        ) : (
          rows.map((briefing) => (
            <Link
              key={briefing.id}
              href={`/briefings/${briefing.id}`}
              className="block px-4 py-4 no-underline hover:bg-white"
            >
              <h2 className="font-medium text-ink">{briefing.title}</h2>
              <p className="mt-1 text-sm text-ink-muted">
                {briefing.periodStart.toLocaleDateString()} – {briefing.periodEnd.toLocaleDateString()}
                {briefing.slackMessageTs ? " · Posted to Slack" : ""}
              </p>
            </Link>
          ))
        )}
      </div>
    </AppShell>
  );
}
