import { z } from "zod";
import type { BriefingItem, BriefingPayload, Feature } from "@/db/schema";
import { optionalEnv } from "./env";

const itemSchema = z.object({
  title: z.string(),
  talkingPoint: z.string(),
  whyItMatters: z.string().optional(),
  url: z.string().nullish(),
  source: z.string().optional(),
  status: z.string().optional(),
});

const payloadSchema = z.object({
  intro: z.string(),
  shipped: z.array(itemSchema),
  inProgress: z.array(itemSchema),
  upcoming: z.array(itemSchema),
});

function toBriefingItem(feature: Feature): BriefingItem {
  return {
    title: feature.title,
    talkingPoint: feature.talkingPoints || feature.summary || "No summary yet.",
    url: feature.sourceUrl,
    source: feature.source,
    status: feature.status,
  };
}

export function fallbackBriefing(featuresList: Feature[]): BriefingPayload {
  return {
    intro:
      "Structured briefing generated without an LLM key. Connect LLM_API_KEY for synthesized talking points.",
    shipped: featuresList.filter((feature) => feature.status === "shipped").map(toBriefingItem),
    inProgress: featuresList.filter((feature) => feature.status === "in_progress").map(toBriefingItem),
    upcoming: featuresList.filter((feature) => feature.status === "upcoming").map(toBriefingItem),
  };
}

function extractJson(text: string) {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("LLM response did not contain JSON");
  }
  return JSON.parse(raw.slice(start, end + 1));
}

const briefingSystem =
  "You write concise product briefings for demos and near-term roadmap conversations. Respond with JSON only.";

export async function complete(
  prompt: string,
  options?: { system?: string; maxTokens?: number },
) {
  const provider = (optionalEnv("LLM_PROVIDER") ?? "anthropic").toLowerCase();
  const apiKey = optionalEnv("LLM_API_KEY");
  if (!apiKey) return null;
  const system = options?.system ?? briefingSystem;
  const maxTokens = options?.maxTokens ?? 2000;

  if (provider === "openai") {
    const model = optionalEnv("LLM_MODEL") ?? "gpt-4.1-mini";
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`OpenAI request failed: ${await response.text()}`);
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? "";
  }

  const model = optionalEnv("LLM_MODEL") ?? "claude-sonnet-4-20250514";
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.2,
      system,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!response.ok) {
    throw new Error(`Anthropic request failed: ${await response.text()}`);
  }
  const data = (await response.json()) as { content?: Array<{ text?: string }> };
  return data.content?.map((block) => block.text ?? "").join("\n") ?? "";
}

export async function synthesizeBriefing(featuresList: Feature[]): Promise<BriefingPayload> {
  if (featuresList.length === 0) {
    return {
      intro: "No feature activity in this period.",
      shipped: [],
      inProgress: [],
      upcoming: [],
    };
  }

  const compact = featuresList.slice(0, 40).map((feature) => ({
    title: feature.title,
    summary: feature.summary,
    status: feature.status,
    source: feature.source,
    url: feature.sourceUrl,
    shippedAt: feature.shippedAt,
    talkingPoints: feature.talkingPoints,
  }));

  const prompt = `Create a briefing from these normalized product features.
Audience: someone running demos and talking about the near-term roadmap.
Return JSON with keys: intro, shipped, inProgress, upcoming.
Each array item: title, talkingPoint (1-2 sentences), whyItMatters, url, source, status.
Keep intro to 2 sentences. Prefer demo-ready language, not engineering jargon.

Features:
${JSON.stringify(compact, null, 2)}`;

  try {
    const text = await complete(prompt);
    if (!text) return fallbackBriefing(featuresList);
    return payloadSchema.parse(extractJson(text));
  } catch {
    return fallbackBriefing(featuresList);
  }
}

export function briefingToMarkdown(title: string, payload: BriefingPayload) {
  const section = (heading: string, items: BriefingItem[]) => {
    if (items.length === 0) return `## ${heading}\n\nNone this period.\n`;
    return `## ${heading}\n\n${items
      .map((item) => {
        const extra = item.whyItMatters ? ` ${item.whyItMatters}` : "";
        const link = item.url ? ` ([source](${item.url}))` : "";
        return `- **${item.title}** — ${item.talkingPoint}${extra}${link}`;
      })
      .join("\n")}\n`;
  };

  return `# ${title}\n\n${payload.intro}\n\n${section("Demo-ready (shipped)", payload.shipped)}\n${section(
    "In flight",
    payload.inProgress,
  )}\n${section("Coming soon", payload.upcoming)}`;
}

export function briefingToSlack(title: string, payload: BriefingPayload) {
  const section = (heading: string, items: BriefingItem[]) => {
    if (items.length === 0) return `*${heading}*\nNone this period.`;
    return `*${heading}*\n${items
      .map((item) => {
        const link = item.url ? ` <${item.url}|source>` : "";
        return `• *${item.title}* — ${item.talkingPoint}${link}`;
      })
      .join("\n")}`;
  };
  return `*${title}*\n${payload.intro}\n\n${section("Demo-ready (shipped)", payload.shipped)}\n\n${section(
    "In flight",
    payload.inProgress,
  )}\n\n${section("Coming soon", payload.upcoming)}`;
}
