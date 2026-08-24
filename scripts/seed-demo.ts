import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

type FeatureSeed = {
  source: string;
  externalId: string;
  title: string;
  summary: string;
  status: string;
  audience: string;
  sourceUrl?: string;
  daysAgo?: number;
  talkingPoints?: string;
};

type BriefingItemSeed = {
  title: string;
  talkingPoint: string;
  url?: string;
  source?: string;
  status?: string;
};

type Catalog = {
  workspace: { name: string; slug: string };
  user: { email: string; name: string };
  connections: Array<{ provider: string; metadata: Record<string, unknown> }>;
  features: FeatureSeed[];
  briefings: Array<{
    title: string;
    daysAgo: number;
    periodDays?: number;
    intro: string;
    shipped: BriefingItemSeed[];
    inProgress: BriefingItemSeed[];
    upcoming: BriefingItemSeed[];
  }>;
};

function loadEnvLocal() {
  const path = resolve(process.cwd(), ".env.local");
  try {
    const text = readFileSync(path, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const eq = trimmed.indexOf("=");
      const key = trimmed.slice(0, eq);
      const value = trimmed.slice(eq + 1);
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // Hosted runs pass DATABASE_URL in the environment.
  }
}

function daysAgo(days?: number) {
  if (days == null) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function toItems(items: BriefingItemSeed[]) {
  return items.map((item) => ({
    title: item.title,
    talkingPoint: item.talkingPoint,
    url: item.url ?? null,
    source: item.source,
    status: item.status,
  }));
}

async function main() {
  loadEnvLocal();
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  const catalog = JSON.parse(
    readFileSync(resolve(process.cwd(), "data/northloop-demo.json"), "utf8"),
  ) as Catalog;
  const sql = postgres(url, { max: 1, prepare: false });

  await sql`alter table features add column if not exists audience text not null default 'sales'`;
  await sql`create index if not exists features_workspace_audience_idx on features (workspace_id, audience)`;

  const [workspace] = await sql<{ id: string }[]>`
    insert into workspaces (name, slug)
    values (${catalog.workspace.name}, ${catalog.workspace.slug})
    on conflict (slug) do update set name = excluded.name, updated_at = now()
    returning id
  `;

  const [user] = await sql<{ id: string }[]>`
    insert into users (email, name)
    values (${catalog.user.email}, ${catalog.user.name})
    on conflict (email) do update set name = excluded.name, updated_at = now()
    returning id
  `;

  await sql`
    insert into workspace_members (workspace_id, user_id, role)
    values (${workspace.id}, ${user.id}, 'owner')
    on conflict (workspace_id, user_id) do nothing
  `;

  await sql`delete from features where workspace_id = ${workspace.id} and external_id like 'sample:%'`;

  for (const connection of catalog.connections) {
    await sql`
      insert into connections (workspace_id, provider, metadata)
      values (${workspace.id}, ${connection.provider}, ${sql.json(connection.metadata as never)})
      on conflict (workspace_id, provider) do update
        set metadata = excluded.metadata, updated_at = now()
    `;
  }

  for (const feature of catalog.features) {
    const shippedAt = daysAgo(feature.daysAgo);
    const slackAt =
      feature.status === "shipped" && feature.daysAgo != null && feature.daysAgo <= 21
        ? shippedAt
        : null;
    await sql`
      insert into features (
        workspace_id, source, external_id, title, summary, status, audience,
        source_url, shipped_at, talking_points, raw, last_seen_at, slack_notified_at, updated_at
      )
      values (
        ${workspace.id}, ${feature.source}, ${feature.externalId}, ${feature.title},
        ${feature.summary}, ${feature.status}, ${feature.audience}, ${feature.sourceUrl ?? null},
        ${shippedAt}, ${feature.talkingPoints ?? null},
        ${sql.json({ demo: true, company: "Northloop", audience: feature.audience })},
        now(), ${slackAt}, now()
      )
      on conflict (workspace_id, source, external_id) do update set
        title = excluded.title,
        summary = excluded.summary,
        status = excluded.status,
        audience = excluded.audience,
        source_url = excluded.source_url,
        shipped_at = excluded.shipped_at,
        talking_points = excluded.talking_points,
        raw = excluded.raw,
        last_seen_at = now(),
        slack_notified_at = excluded.slack_notified_at,
        updated_at = now()
    `;
  }

  await sql`delete from briefings where workspace_id = ${workspace.id} and (payload->>'demo') = 'true'`;

  for (const briefing of catalog.briefings) {
    const periodEnd = daysAgo(briefing.daysAgo) ?? new Date();
    const periodStart = new Date(periodEnd.getTime() - (briefing.periodDays ?? 7) * 24 * 60 * 60 * 1000);
    const payload = {
      demo: true,
      intro: briefing.intro,
      shipped: toItems(briefing.shipped),
      inProgress: toItems(briefing.inProgress),
      upcoming: toItems(briefing.upcoming),
    };
    const body = [
      `# ${briefing.title}`,
      "",
      briefing.intro,
      "",
      "## Demo-ready",
      ...briefing.shipped.map((item) => `- **${item.title}** — ${item.talkingPoint}`),
      "",
      "## In flight",
      ...briefing.inProgress.map((item) => `- **${item.title}** — ${item.talkingPoint}`),
      "",
      "## Coming soon",
      ...briefing.upcoming.map((item) => `- **${item.title}** — ${item.talkingPoint}`),
    ].join("\n");
    await sql`
      insert into briefings (workspace_id, title, body_markdown, payload, period_start, period_end)
      values (${workspace.id}, ${briefing.title}, ${body}, ${sql.json(payload)}, ${periodStart}, ${periodEnd})
    `;
  }

  const counts = await sql<{ audience: string; status: string; n: number }[]>`
    select audience, status, count(*)::int as n
    from features
    where workspace_id = ${workspace.id}
    group by 1, 2
    order by 1, 2
  `;
  console.log(`Seeded Northloop workspace ${workspace.id}`);
  for (const row of counts) {
    console.log(`  ${row.audience.padEnd(9)} ${row.status.padEnd(13)} ${row.n}`);
  }
  await sql.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
