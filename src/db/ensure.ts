import { sql } from "drizzle-orm";
import { getDb } from "@/db";

let pending: Promise<void> | null = null;

export async function ensureContentSchema() {
  if (!pending) {
    pending = (async () => {
      const db = getDb();
      await db.execute(sql`
        create table if not exists documents (
          id uuid primary key default gen_random_uuid(),
          workspace_id uuid not null references workspaces(id) on delete cascade,
          feature_id uuid not null references features(id) on delete cascade,
          kind text not null,
          title text not null,
          body_markdown text not null,
          payload jsonb not null,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        )
      `);
      await db.execute(sql`
        create unique index if not exists documents_workspace_feature_kind_idx
        on documents (workspace_id, feature_id, kind)
      `);
      await db.execute(sql`
        create index if not exists documents_workspace_created_idx
        on documents (workspace_id, created_at)
      `);
    })();
  }
  await pending;
}
