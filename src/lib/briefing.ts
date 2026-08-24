import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { getDb } from "@/db";
import { briefings, features, type Feature } from "@/db/schema";
import { briefingToMarkdown, briefingToSlack, synthesizeBriefing } from "@/lib/llm";
import { postSlackMessage } from "@/lib/slack";

function weekTitle(now = new Date()) {
  return `Wheel briefing · ${now.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}

export async function featuresForBriefing(workspaceId: string, periodStart: Date) {
  const db = getDb();
  const rows = await db.query.features.findMany({
    where: and(
      eq(features.workspaceId, workspaceId),
      eq(features.audience, "sales"),
      or(
        inArray(features.status, ["in_progress", "upcoming"]),
        gte(features.shippedAt, periodStart),
        gte(features.updatedAt, periodStart),
      ),
    ),
    orderBy: [desc(features.shippedAt), desc(features.updatedAt)],
    limit: 80,
  });
  return rows;
}

export async function generateAndStoreBriefing(workspaceId: string, postToSlack = true) {
  const periodEnd = new Date();
  const periodStart = new Date(periodEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
  const featureRows: Feature[] = await featuresForBriefing(workspaceId, periodStart);
  const payload = await synthesizeBriefing(featureRows);
  const title = weekTitle(periodEnd);
  const bodyMarkdown = briefingToMarkdown(title, payload);

  let slackChannelId: string | null = null;
  let slackMessageTs: string | null = null;
  if (postToSlack) {
    try {
      const posted = await postSlackMessage(workspaceId, briefingToSlack(title, payload));
      slackChannelId = posted.channelId;
      slackMessageTs = posted.ts ?? null;
    } catch (error) {
      if (postToSlack && error instanceof Error && error.message !== "Slack is not connected for this workspace") {
        // Keep the briefing even if Slack posting fails.
        slackChannelId = null;
      }
    }
  }

  const db = getDb();
  const [created] = await db
    .insert(briefings)
    .values({
      workspaceId,
      title,
      bodyMarkdown,
      payload,
      periodStart,
      periodEnd,
      slackChannelId,
      slackMessageTs,
    })
    .returning();

  return created;
}
