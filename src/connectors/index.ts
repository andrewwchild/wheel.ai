import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { connections, features } from "@/db/schema";
import type { NormalizedFeature, SourceConnector } from "./types";
import { githubConnector } from "./github";
import { jiraConnector } from "./jira";
import { notifyShippedFeatures, notifyUnnotifiedShippedFeatures, shouldNotifyShipped } from "@/lib/slack";

const connectors: Record<string, SourceConnector> = {
  github: githubConnector,
  jira: jiraConnector,
};

export function getConnector(provider: string): SourceConnector | null {
  return connectors[provider] ?? null;
}

export async function getWorkspaceConnection(workspaceId: string, provider: string) {
  const db = getDb();
  return db.query.connections.findFirst({
    where: and(eq(connections.workspaceId, workspaceId), eq(connections.provider, provider)),
  });
}

export async function upsertConnection(input: {
  workspaceId: string;
  provider: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const db = getDb();
  const existing = await getWorkspaceConnection(input.workspaceId, input.provider);
  const { encryptSecret } = await import("@/lib/encryption");

  const encryptedAccessToken =
    input.accessToken !== undefined
      ? input.accessToken
        ? encryptSecret(input.accessToken)
        : null
      : existing?.encryptedAccessToken;
  const encryptedRefreshToken =
    input.refreshToken !== undefined
      ? input.refreshToken
        ? encryptSecret(input.refreshToken)
        : null
      : existing?.encryptedRefreshToken;

  if (existing) {
    const [updated] = await db
      .update(connections)
      .set({
        encryptedAccessToken,
        encryptedRefreshToken,
        metadata: { ...existing.metadata, ...input.metadata },
        updatedAt: new Date(),
      })
      .where(eq(connections.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(connections)
    .values({
      workspaceId: input.workspaceId,
      provider: input.provider,
      encryptedAccessToken,
      encryptedRefreshToken,
      metadata: input.metadata ?? {},
    })
    .returning();
  return created;
}

export async function upsertFeatures(workspaceId: string, items: NormalizedFeature[]) {
  const db = getDb();
  const now = new Date();
  const existingRows =
    items.length === 0
      ? []
      : await db.query.features.findMany({
          where: and(
            eq(features.workspaceId, workspaceId),
            inArray(
              features.externalId,
              items.map((item) => item.externalId),
            ),
          ),
        });
  const existingByKey = new Map(
    existingRows.map((row) => [`${row.source}:${row.externalId}`, row] as const),
  );

  for (const item of items) {
    await db
      .insert(features)
      .values({
        workspaceId,
        source: item.source,
        externalId: item.externalId,
        title: item.title,
        summary: item.summary,
        status: item.status,
        sourceUrl: item.sourceUrl,
        shippedAt: item.shippedAt ?? null,
        talkingPoints: item.talkingPoints ?? null,
        raw: item.raw ?? {},
        lastSeenAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [features.workspaceId, features.source, features.externalId],
        set: {
          title: item.title,
          summary: item.summary,
          status: item.status,
          sourceUrl: item.sourceUrl,
          shippedAt: item.shippedAt ?? null,
          talkingPoints: item.talkingPoints ?? null,
          raw: item.raw ?? {},
          lastSeenAt: now,
          updatedAt: now,
        },
      });
  }

  return items.filter((item) =>
    shouldNotifyShipped(existingByKey.get(`${item.source}:${item.externalId}`), item),
  );
}

export async function ingestWorkspace(workspaceId: string, since?: Date) {
  const db = getDb();
  const workspaceConnections = await db.query.connections.findMany({
    where: eq(connections.workspaceId, workspaceId),
  });

  const lookback = since ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const errors: string[] = [];
  let count = 0;
  const newlyShipped: NormalizedFeature[] = [];

  for (const connection of workspaceConnections) {
    const connector = getConnector(connection.provider);
    if (!connector) continue;
    try {
      const items = await connector.ingest(workspaceId, lookback);
      const toNotify = await upsertFeatures(workspaceId, items);
      newlyShipped.push(...toNotify);
      count += items.length;
      await db
        .update(connections)
        .set({
          metadata: { ...connection.metadata, lastIngestAt: new Date().toISOString() },
          updatedAt: new Date(),
        })
        .where(eq(connections.id, connection.id));
    } catch (error) {
      errors.push(
        `${connection.provider}: ${error instanceof Error ? error.message : "Unknown ingest error"}`,
      );
    }
  }

  const slackFromIngest = await notifyShippedFeatures(workspaceId, newlyShipped);
  const slackPending = await notifyUnnotifiedShippedFeatures(workspaceId);
  return {
    count,
    errors,
    connections: workspaceConnections.length,
    slackPosted: slackFromIngest.posted + slackPending.posted,
  };
}
