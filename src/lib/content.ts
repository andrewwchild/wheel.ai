import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  documents,
  type CollateralPayload,
  type DocumentKind,
  type FaqPayload,
  type Feature,
} from "@/db/schema";
import { complete } from "@/lib/llm";

const faqSchema = z.object({
  title: z.string(),
  intro: z.string(),
  audience: z.string(),
  questions: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .min(3),
});

const collateralSchema = z.object({
  title: z.string(),
  oneLiner: z.string(),
  whoItsFor: z.string(),
  whatChanged: z.string(),
  demoScript: z.array(z.string()).min(2),
  objections: z
    .array(z.object({ objection: z.string(), response: z.string() }))
    .min(2),
  emailBlurb: z.string(),
});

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

function compactFeature(feature: Feature) {
  return {
    title: feature.title,
    summary: feature.summary,
    talkingPoints: feature.talkingPoints,
    status: feature.status,
    audience: feature.audience,
    source: feature.source,
    url: feature.sourceUrl,
    shippedAt: feature.shippedAt,
  };
}

function statusPhrase(feature: Feature) {
  if (feature.status === "shipped") {
    return feature.shippedAt
      ? ` It shipped ${feature.shippedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}.`
      : " It is generally available.";
  }
  if (feature.status === "in_progress") {
    return " It is in flight — do not promise a date, but you can preview the direction.";
  }
  return " It is on the near-term roadmap. Treat this as coming soon, not as a live capability.";
}

export function fallbackFaq(feature: Feature): FaqPayload {
  const summary = feature.summary || feature.talkingPoints || `${feature.title} is now in the product.`;
  const how = feature.talkingPoints || summary;
  const live = feature.status === "shipped";

  return {
    kind: "faq",
    title: `${feature.title} — help article`,
    intro: `${summary}${statusPhrase(feature)}`,
    audience: live
      ? "Customers, AEs, and support can use this as a help-center article."
      : "Internal enablement only until this ships. Do not publish to the customer help center yet.",
    questions: [
      { question: `What is ${feature.title}?`, answer: summary },
      {
        question: "Who is this for?",
        answer:
          feature.audience === "internal"
            ? "This is an internal platform change. Share it with operators, not as a customer-facing sales motion."
            : "Account teams running demos and customers who will feel this in the product. Lead with the customer outcome, not the implementation.",
      },
      {
        question: live ? "How do I use it?" : "What can I say about it today?",
        answer: how,
      },
      {
        question: "What should I tell a customer who asks why this matters?",
        answer: feature.talkingPoints || summary,
      },
      {
        question: live ? "Is this generally available?" : "When will this be available?",
        answer: live
          ? "Yes. Use the current product — do not describe this as a beta unless a source note says otherwise."
          : "Not yet. Offer a preview of the direction and route date questions to the account team or product.",
      },
    ],
  };
}

export function fallbackCollateral(feature: Feature): CollateralPayload {
  const summary = feature.summary || `${feature.title} is in the current product story.`;
  const demo = feature.talkingPoints || summary;
  const live = feature.status === "shipped";

  return {
    kind: "collateral",
    title: `${feature.title} — sales one-pager`,
    oneLiner: summary,
    whoItsFor:
      feature.audience === "internal"
        ? "Internal operators. Do not take this into a customer meeting as a product announcement."
        : "AEs, SEs, and CSMs who need a talk track without waiting on a PMM write-up.",
    whatChanged: `${summary}${statusPhrase(feature)}`,
    demoScript: live
      ? [
          `Open the workspace and name the feature: ${feature.title}.`,
          demo,
          "Stop and ask what this would replace in their current process.",
        ]
      : [
          `Frame this as near-term direction, not a live capability: ${feature.title}.`,
          demo,
          "If they ask for a date, take the note and do not invent a commit.",
        ],
    objections: [
      {
        objection: "Is this vaporware / still in beta?",
        response: live
          ? "It is shipped. Walk the live path in the demo tenant instead of slides."
          : "It is not GA yet. Share the problem it solves and keep the date out of the email.",
      },
      {
        objection: "We already do this in a spreadsheet / another tool.",
        response: `${demo} Position Northloop as the system of record, not another tracker.`,
      },
      {
        objection: "Who owns rollout on our side?",
        response:
          "Name the AE plus one operator. Offer a 15-minute enablement pass using this one-pager — no custom PMM deck required.",
      },
    ],
    emailBlurb: live
      ? `Quick update: ${feature.title} is live. ${summary} If useful, I can walk it in 10 minutes on the next call.`
      : `Sharing a near-term product direction: ${feature.title}. ${summary} Happy to preview once it is ready — no action needed from you yet.`,
  };
}

export function faqToMarkdown(payload: FaqPayload) {
  const questions = payload.questions
    .map((item) => `### ${item.question}\n\n${item.answer}`)
    .join("\n\n");
  return `# ${payload.title}\n\n${payload.intro}\n\n_${payload.audience}_\n\n## Questions\n\n${questions}\n`;
}

export function collateralToMarkdown(payload: CollateralPayload) {
  const demo = payload.demoScript.map((step, index) => `${index + 1}. ${step}`).join("\n");
  const objections = payload.objections
    .map((item) => `**${item.objection}**\n${item.response}`)
    .join("\n\n");
  return `# ${payload.title}\n\n**One-liner:** ${payload.oneLiner}\n\n## Who it is for\n\n${payload.whoItsFor}\n\n## What changed\n\n${payload.whatChanged}\n\n## Demo script\n\n${demo}\n\n## Objection handles\n\n${objections}\n\n## Email you can send\n\n${payload.emailBlurb}\n`;
}

const writerSystem =
  "You write customer-facing enablement for sales and support. No engineering jargon. Respond with JSON only.";

export async function synthesizeFaq(feature: Feature): Promise<FaqPayload> {
  const prompt = `Write a help-center FAQ / support article from this product feature.
Goal: sales and support can paste this into a help center without waiting on eng or PMM.
If status is not shipped, mark it as internal-only and do not claim it is generally available.
Return JSON: title, intro, audience, questions (array of {question, answer}, 5 items).
Keep answers to 2-4 sentences.

Feature:
${JSON.stringify(compactFeature(feature), null, 2)}`;

  try {
    const text = await complete(prompt, { system: writerSystem, maxTokens: 2500 });
    if (!text) return fallbackFaq(feature);
    const parsed = faqSchema.parse(extractJson(text));
    return { ...parsed, kind: "faq" };
  } catch {
    return fallbackFaq(feature);
  }
}

export async function synthesizeCollateral(feature: Feature): Promise<CollateralPayload> {
  const prompt = `Write sales collateral / a one-pager from this product feature.
Goal: an AE can demo and email this without a custom PMM deck.
If status is not shipped, keep language as coming-soon and never invent a ship date.
Return JSON: title, oneLiner, whoItsFor, whatChanged, demoScript (3 short steps), objections (3 items of {objection, response}), emailBlurb (4-6 sentences max).

Feature:
${JSON.stringify(compactFeature(feature), null, 2)}`;

  try {
    const text = await complete(prompt, { system: writerSystem, maxTokens: 2500 });
    if (!text) return fallbackCollateral(feature);
    const parsed = collateralSchema.parse(extractJson(text));
    return { ...parsed, kind: "collateral" };
  } catch {
    return fallbackCollateral(feature);
  }
}

export async function generateFeatureDocument(feature: Feature, kind: DocumentKind) {
  const payload =
    kind === "faq" ? await synthesizeFaq(feature) : await synthesizeCollateral(feature);
  const bodyMarkdown =
    payload.kind === "faq" ? faqToMarkdown(payload) : collateralToMarkdown(payload);
  const db = getDb();
  const existing = await db.query.documents.findFirst({
    where: and(
      eq(documents.workspaceId, feature.workspaceId),
      eq(documents.featureId, feature.id),
      eq(documents.kind, kind),
    ),
  });

  if (existing) {
    const [updated] = await db
      .update(documents)
      .set({
        title: payload.title,
        bodyMarkdown,
        payload,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, existing.id))
      .returning();
    if (!updated) throw new Error("Failed to update document");
    return updated;
  }

  const [created] = await db
    .insert(documents)
    .values({
      workspaceId: feature.workspaceId,
      featureId: feature.id,
      kind,
      title: payload.title,
      bodyMarkdown,
      payload,
    })
    .returning();
  if (!created) throw new Error("Failed to create document");
  return created;
}
