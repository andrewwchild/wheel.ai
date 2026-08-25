import { WebClient, type KnownBlock } from "@slack/web-api";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { connections, features, type Feature } from "@/db/schema";
import type { NormalizedFeature } from "@/connectors/types";
import { decryptSecret } from "./encryption";
import { appUrl, optionalEnv, requireEnv } from "./env";

export function isSlackConfigured() {
  return Boolean(optionalEnv("SLACK_CLIENT_ID") && optionalEnv("SLACK_CLIENT_SECRET"));
}

export function slackAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_id: requireEnv("SLACK_CLIENT_ID"),
    scope: "channels:read,groups:read,channels:join,chat:write,commands,app_mentions:read",
    redirect_uri: `${appUrl()}/api/slack/callback`,
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeSlackCode(code: string) {
  const body = new URLSearchParams({
    client_id: requireEnv("SLACK_CLIENT_ID"),
    client_secret: requireEnv("SLACK_CLIENT_SECRET"),
    code,
    redirect_uri: `${appUrl()}/api/slack/callback`,
  });
  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await response.json()) as {
    ok: boolean;
    error?: string;
    access_token?: string;
    team?: { id?: string; name?: string };
    incoming_webhook?: { channel_id?: string };
  };
  if (!data.ok || !data.access_token) {
    throw new Error(data.error ?? "Slack OAuth failed");
  }
  return data;
}

async function slackClient(workspaceId: string) {
  const db = getDb();
  const connection = await db.query.connections.findFirst({
    where: and(eq(connections.workspaceId, workspaceId), eq(connections.provider, "slack")),
  });
  if (!connection?.encryptedAccessToken) {
    throw new Error("Slack is not connected for this workspace");
  }
  return {
    client: new WebClient(decryptSecret(connection.encryptedAccessToken)),
    connection,
  };
}

export async function listSlackChannels(workspaceId: string) {
  const { client } = await slackClient(workspaceId);
  const channels: Array<{ id: string; name: string; isPrivate: boolean }> = [];
  let cursor: string | undefined;
  do {
    const result = await client.conversations.list({
      exclude_archived: true,
      limit: 200,
      types: "public_channel,private_channel",
      cursor,
    });
    for (const channel of result.channels ?? []) {
      if (channel.id && channel.name) {
        channels.push({
          id: channel.id,
          name: channel.name,
          isPrivate: Boolean(channel.is_private),
        });
      }
    }
    cursor = result.response_metadata?.next_cursor || undefined;
  } while (cursor);
  return channels.sort((a, b) => a.name.localeCompare(b.name));
}

export async function postSlackMessage(
  workspaceId: string,
  text: string,
  blocks?: KnownBlock[],
  options?: { channelId?: string; threadTs?: string },
) {
  const { client, connection } = await slackClient(workspaceId);
  const channelId = options?.channelId ?? connection.metadata?.channelId;
  if (typeof channelId !== "string" || !channelId) {
    throw new Error("No Slack channel selected");
  }
  try {
    await client.conversations.join({ channel: channelId });
  } catch {
    // Private channels cannot be joined this way; posting will fail if the bot is not a member.
  }
  const result = await client.chat.postMessage({
    channel: channelId,
    text,
    blocks,
    thread_ts: options?.threadTs,
    mrkdwn: true,
    unfurl_links: false,
  });
  return { channelId, ts: result.ts };
}

export async function findWorkspaceIdBySlackTeam(teamId?: string) {
  const db = getDb();
  const rows = await db.query.connections.findMany({
    where: eq(connections.provider, "slack"),
  });
  if (rows.length === 0) return null;
  if (teamId) {
    const match = rows.find((row) => row.metadata?.teamId === teamId);
    if (match) return match.workspaceId;
  }
  return rows[0]?.workspaceId ?? null;
}

function clip(value: string | null | undefined, max = 280) {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function escapeMrkdwn(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function shippedFeatureSlackPayload(feature: NormalizedFeature, featureId?: string) {
  const summary = clip(feature.summary || feature.talkingPoints);
  const sourceLabel = feature.source === "github" ? "GitHub" : feature.source === "jira" ? "Jira" : feature.source;
  const link = feature.sourceUrl;
  const text = link
    ? `Shipped: ${feature.title}\n${summary}\n${link}`
    : `Shipped: ${feature.title}\n${summary}`;

  const blocks: KnownBlock[] = [
    {
      type: "header",
      text: { type: "plain_text", text: "Feature shipped", emoji: false },
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${escapeMrkdwn(feature.title)}*${summary ? `\n${escapeMrkdwn(summary)}` : ""}`,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: link ? `${sourceLabel} · <${link}|Open source>` : sourceLabel,
        },
      ],
    },
  ];

  if (featureId) {
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: "wheel_create_faq",
          text: { type: "plain_text", text: "Create FAQ / help article" },
          value: `faq:${featureId}`,
        },
        {
          type: "button",
          action_id: "wheel_create_collateral",
          text: { type: "plain_text", text: "Create sales collateral" },
          value: `collateral:${featureId}`,
        },
      ],
    });
  }

  return { text, blocks };
}

export async function notifyShippedFeatures(workspaceId: string, items: NormalizedFeature[]) {
  if (items.length === 0) return { posted: 0, skipped: true as const };
  const connection = await getSlackConnection(workspaceId);
  if (!connection?.encryptedAccessToken || typeof connection.metadata?.channelId !== "string") {
    return { posted: 0, skipped: true as const };
  }

  const db = getDb();
  let posted = 0;
  for (const item of items) {
    try {
      const row = await db.query.features.findFirst({
        where: and(
          eq(features.workspaceId, workspaceId),
          eq(features.source, item.source),
          eq(features.externalId, item.externalId),
        ),
      });
      const payload = shippedFeatureSlackPayload(item, row?.id);
      await postSlackMessage(workspaceId, payload.text, payload.blocks);
      await db
        .update(features)
        .set({ slackNotifiedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(features.workspaceId, workspaceId),
            eq(features.source, item.source),
            eq(features.externalId, item.externalId),
          ),
        );
      posted += 1;
    } catch {
      // Keep ingest going if a single Slack post fails.
    }
  }
  return { posted, skipped: false as const };
}

function toNormalized(feature: Feature): NormalizedFeature {
  return {
    source: feature.source as NormalizedFeature["source"],
    externalId: feature.externalId,
    title: feature.title,
    summary: feature.summary,
    status: feature.status as NormalizedFeature["status"],
    sourceUrl: feature.sourceUrl,
    shippedAt: feature.shippedAt,
    talkingPoints: feature.talkingPoints,
  };
}

export async function notifyUnnotifiedShippedFeatures(workspaceId: string) {
  const db = getDb();
  const rows = await db.query.features.findMany({
    where: and(
      eq(features.workspaceId, workspaceId),
      eq(features.status, "shipped"),
      eq(features.audience, "sales"),
      isNull(features.slackNotifiedAt),
    ),
  });
  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  const items = rows
    .filter((row) => !row.shippedAt || row.shippedAt.getTime() >= cutoff)
    .map(toNormalized);
  return notifyShippedFeatures(workspaceId, items);
}

export function shouldNotifyShipped(existing: Feature | undefined, incoming: NormalizedFeature) {
  if (incoming.status !== "shipped") return false;
  if (existing?.slackNotifiedAt) return false;
  if (existing && existing.status === "shipped") return false;
  if (incoming.shippedAt) {
    const ageMs = Date.now() - incoming.shippedAt.getTime();
    if (ageMs > 36 * 60 * 60 * 1000) return false;
  }
  return true;
}

export async function getSlackConnection(workspaceId: string) {
  const db = getDb();
  return db.query.connections.findFirst({
    where: and(eq(connections.workspaceId, workspaceId), eq(connections.provider, "slack")),
  });
}
