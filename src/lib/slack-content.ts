import { and, desc, eq, ilike, or } from "drizzle-orm";
import type { KnownBlock } from "@slack/web-api";
import { getDb } from "@/db";
import { features, type Document, type DocumentKind, type Feature } from "@/db/schema";
import { ensureContentSchema } from "@/db/ensure";
import { generateFeatureDocument } from "@/lib/content";
import { appUrl } from "@/lib/env";
import { postSlackMessage } from "@/lib/slack";

function clip(value: string, max = 2800) {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function escapeMrkdwn(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function parseContentKind(input: string): DocumentKind | null {
  const value = input.trim().toLowerCase();
  if (value === "faq" || value === "help" || value === "article") return "faq";
  if (value === "collateral" || value === "sales" || value === "asset" || value === "one-pager") {
    return "collateral";
  }
  return null;
}

export async function findFeaturesForSlack(workspaceId: string, query?: string) {
  const db = getDb();
  const conditions = [eq(features.workspaceId, workspaceId), eq(features.audience, "sales")];
  if (query?.trim()) {
    const needle = `%${query.trim()}%`;
    conditions.push(or(ilike(features.title, needle), ilike(features.summary, needle))!);
  }
  return db.query.features.findMany({
    where: and(...conditions),
    orderBy: [desc(features.shippedAt), desc(features.updatedAt)],
    limit: query?.trim() ? 8 : 20,
  });
}

function documentBlocks(document: Document): KnownBlock[] {
  const kindLabel = document.kind === "faq" ? "FAQ / help article" : "Sales collateral";
  const link = `${appUrl()}/content/${document.id}`;
  const blocks: KnownBlock[] = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${escapeMrkdwn(kindLabel)}*\n*${escapeMrkdwn(document.title)}*`,
      },
    },
  ];

  if (document.payload.kind === "faq") {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: clip(escapeMrkdwn(document.payload.intro), 2000) },
    });
    for (const item of document.payload.questions.slice(0, 5)) {
      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${escapeMrkdwn(item.question)}*\n${clip(escapeMrkdwn(item.answer), 1600)}`,
        },
      });
    }
  } else {
    const payload = document.payload;
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: clip(`*One-liner:* ${escapeMrkdwn(payload.oneLiner)}`, 2000) },
    });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Who it is for*\n${clip(escapeMrkdwn(payload.whoItsFor), 1200)}`,
      },
    });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Demo script*\n${payload.demoScript.map((step, index) => `${index + 1}. ${escapeMrkdwn(step)}`).join("\n")}`,
      },
    });
    const objections = payload.objections
      .slice(0, 3)
      .map((item) => `*${escapeMrkdwn(item.objection)}*\n${escapeMrkdwn(item.response)}`)
      .join("\n\n");
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: clip(`*Objection handles*\n${objections}`, 2800) },
    });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Email you can send*\n${clip(escapeMrkdwn(payload.emailBlurb), 1600)}`,
      },
    });
  }

  blocks.push({
    type: "context",
    elements: [
      {
        type: "mrkdwn",
        text: `Visible to this channel · <${link}|Open in Wheel to copy markdown>`,
      },
    ],
  });
  return blocks.slice(0, 48);
}

function featurePickerBlocks(kind: DocumentKind, rows: Feature[]): KnownBlock[] {
  const label = kind === "faq" ? "FAQ / help article" : "sales collateral";
  return [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `Which feature should I write ${label} for? The result is posted as a thread comment in this channel.`,
      },
      accessory: {
        type: "static_select",
        action_id: kind === "faq" ? "wheel_pick_faq" : "wheel_pick_collateral",
        placeholder: { type: "plain_text", text: "Choose a feature" },
        options: rows.slice(0, 20).map((feature) => ({
          text: { type: "plain_text", text: feature.title.slice(0, 75) },
          value: `${kind}:${feature.id}`,
        })),
      },
    },
  ];
}

export async function postContentToSlackThread(input: {
  workspaceId: string;
  channelId: string;
  threadTs?: string;
  kind: DocumentKind;
  feature: Feature;
}) {
  await ensureContentSchema();
  const document = await generateFeatureDocument(input.feature, input.kind);
  const kindLabel = input.kind === "faq" ? "FAQ / help article" : "Sales collateral";
  const text = `${kindLabel}: ${document.title}`;

  let threadTs = input.threadTs;
  if (!threadTs) {
    const parent = await postSlackMessage(input.workspaceId, text, undefined, {
      channelId: input.channelId,
    });
    threadTs = parent.ts;
  }

  await postSlackMessage(input.workspaceId, text, documentBlocks(document), {
    channelId: input.channelId,
    threadTs,
  });
  return document;
}

export async function fulfillSlackContentRequest(input: {
  workspaceId: string;
  channelId: string;
  threadTs?: string;
  kind: DocumentKind;
  featureId?: string;
  query?: string;
}) {
  const db = getDb();

  if (input.featureId) {
    const feature = await db.query.features.findFirst({
      where: and(eq(features.id, input.featureId), eq(features.workspaceId, input.workspaceId)),
    });
    if (!feature) {
      await postSlackMessage(input.workspaceId, "I could not find that feature in Wheel.", undefined, {
        channelId: input.channelId,
        threadTs: input.threadTs,
      });
      return;
    }
    await postContentToSlackThread({ ...input, feature });
    return;
  }

  const matches = await findFeaturesForSlack(input.workspaceId, input.query);
  if (matches.length === 0) {
    await postSlackMessage(
      input.workspaceId,
      `No sales-facing feature matched "${input.query ?? ""}". Try a title from the Features page.`,
      undefined,
      { channelId: input.channelId, threadTs: input.threadTs },
    );
    return;
  }
  if (matches.length === 1) {
    await postContentToSlackThread({ ...input, feature: matches[0] });
    return;
  }

  await postSlackMessage(
    input.workspaceId,
    "Pick a feature to write enablement for.",
    featurePickerBlocks(input.kind, matches),
    { channelId: input.channelId, threadTs: input.threadTs },
  );
}

const kindPatterns: Array<{ kind: DocumentKind; pattern: RegExp }> = [
  {
    kind: "collateral",
    pattern: /\b(sales collateral|collateral|sales asset|one[- ]?pager|battle ?card|enablement)\b/i,
  },
  {
    kind: "faq",
    pattern: /\b(faqs?|help article|help doc(?:ument)?s?|help cent(?:er|re)|article)\b/i,
  },
];

// Words people wrap a request in. Only stripped from the edges, so a feature
// title like "Usage caps for teams" survives intact.
const fillerWords = new Set([
  "a", "an", "the", "for", "on", "about", "of", "please", "pls", "can", "you",
  "could", "would", "write", "created", "create", "make", "generate", "draft",
  "build", "me", "us", "i", "need", "want", "get", "some", "and", "to", "do",
  "hey", "hi", "thanks", "wheel",
]);

function cleanQuery(value: string) {
  const words = value
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
  while (words.length && fillerWords.has(words[0].toLowerCase())) words.shift();
  while (words.length && fillerWords.has(words[words.length - 1].toLowerCase())) words.pop();
  const query = words.join(" ");
  return query || undefined;
}

/**
 * Pulls a content kind and feature name out of free-form text, so both
 * "collateral Ledger Sync" and "can you write sales collateral for Ledger Sync?"
 * resolve the same way.
 */
export function parseContentRequest(text: string) {
  const cleaned = text.replace(/<@[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  let best: { kind: DocumentKind; index: number; length: number } | null = null;
  for (const { kind, pattern } of kindPatterns) {
    const match = pattern.exec(cleaned);
    if (!match) continue;
    if (!best || match.index < best.index) {
      best = { kind, index: match.index, length: match[0].length };
    }
  }
  if (!best) return null;

  // The feature name usually trails the keyword ("collateral for Ledger Sync"),
  // but tolerate it leading ("Ledger Sync collateral").
  const before = cleanQuery(cleaned.slice(0, best.index));
  const trailing = cleanQuery(cleaned.slice(best.index + best.length));
  return { kind: best.kind, query: trailing ?? before };
}

export function parseSlashText(text: string) {
  const trimmed = text.trim();
  if (!trimmed || /^help$/i.test(trimmed)) {
    return { help: true as const };
  }
  const parsed = parseContentRequest(trimmed);
  if (!parsed) {
    return { help: true as const };
  }
  return { help: false as const, kind: parsed.kind, query: parsed.query };
}

export const slashHelpText =
  "Use `/wheel faq [feature]` or `/wheel collateral [feature]`, and I post the write-up in the channel so everyone can reuse it. Slack blocks slash commands inside threads — in a thread, mention me instead: `@Wheel collateral [feature]`. Leave the feature name off to pick from a list.";
