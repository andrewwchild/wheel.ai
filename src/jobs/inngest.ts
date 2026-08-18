import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import { ingestWorkspace } from "@/connectors";
import { generateAndStoreBriefing } from "@/lib/briefing";
import { optionalEnv } from "@/lib/env";
import { inngest } from "./client";

export const ingestAllWorkspaces = inngest.createFunction(
  { id: "ingest-all-workspaces" },
  { cron: "0 */6 * * *" },
  async () => {
    const db = getDb();
    const rows = await db.select({ id: workspaces.id }).from(workspaces);
    const results = [];
    for (const row of rows) {
      results.push({ workspaceId: row.id, ...(await ingestWorkspace(row.id)) });
    }
    return { results };
  },
);

export const weeklyBriefing = inngest.createFunction(
  { id: "weekly-briefing" },
  { cron: "0 15 * * 1" },
  async () => {
    const db = getDb();
    const rows = await db.select({ id: workspaces.id }).from(workspaces);
    const results = [];
    for (const row of rows) {
      const briefing = await generateAndStoreBriefing(row.id, true);
      results.push({ workspaceId: row.id, briefingId: briefing.id });
    }
    return { results };
  },
);

export const ingestRequested = inngest.createFunction(
  { id: "ingest-requested" },
  { event: "wheel/ingest.requested" },
  async ({ event }) => {
    const workspaceId = event.data.workspaceId as string;
    return ingestWorkspace(workspaceId);
  },
);

export const briefingRequested = inngest.createFunction(
  { id: "briefing-requested" },
  { event: "wheel/briefing.requested" },
  async ({ event }) => {
    const workspaceId = event.data.workspaceId as string;
    const briefing = await generateAndStoreBriefing(workspaceId, event.data.postToSlack !== false);
    return { briefingId: briefing.id };
  },
);

export const functions = [ingestAllWorkspaces, weeklyBriefing, ingestRequested, briefingRequested];

export async function requestIngest(workspaceId: string) {
  if (optionalEnv("INNGEST_EVENT_KEY")) {
    await inngest.send({ name: "wheel/ingest.requested", data: { workspaceId } });
    return { queued: true };
  }
  return ingestWorkspace(workspaceId);
}

export async function requestBriefing(workspaceId: string, postToSlack = true) {
  if (optionalEnv("INNGEST_EVENT_KEY")) {
    await inngest.send({
      name: "wheel/briefing.requested",
      data: { workspaceId, postToSlack },
    });
    return { queued: true };
  }
  const briefing = await generateAndStoreBriefing(workspaceId, postToSlack);
  return { briefingId: briefing.id };
}

export { inngest };
