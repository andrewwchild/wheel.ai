import { NextRequest, NextResponse } from "next/server";
import { fulfillSlackContentRequest, parseContentKind } from "@/lib/slack-content";
import { verifySlackSignature } from "@/lib/slack-verify";
import { findWorkspaceIdBySlackTeam, postSlackMessage } from "@/lib/slack";

type SlackEvent = {
  type?: string;
  subtype?: string;
  text?: string;
  channel?: string;
  ts?: string;
  thread_ts?: string;
  bot_id?: string;
};

type EventPayload = {
  type?: string;
  challenge?: string;
  team_id?: string;
  event?: SlackEvent;
};

const helpText =
  "Mention me with `faq <feature>` or `collateral <feature>` and I will post the write-up in this thread.";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-slack-request-timestamp");
  const signature = request.headers.get("x-slack-signature");
  if (!verifySlackSignature(rawBody, timestamp, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as EventPayload;
  if (payload.type === "url_verification" && payload.challenge) {
    return NextResponse.json({ challenge: payload.challenge });
  }

  const event = payload.event;
  if (!event || event.type !== "app_mention" || event.bot_id || event.subtype) {
    return NextResponse.json({ ok: true });
  }

  const channelId = event.channel;
  if (!channelId) return NextResponse.json({ ok: true });

  const workspaceId = await findWorkspaceIdBySlackTeam(payload.team_id);
  if (!workspaceId) return NextResponse.json({ ok: true });

  const threadTs = event.thread_ts ?? event.ts;
  const words = (event.text ?? "")
    .replace(/<@[^>]+>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const kind = parseContentKind(words[0] ?? "");

  if (!kind) {
    void postSlackMessage(workspaceId, helpText, undefined, { channelId, threadTs }).catch(
      () => undefined,
    );
    return NextResponse.json({ ok: true });
  }

  void fulfillSlackContentRequest({
    workspaceId,
    channelId,
    threadTs,
    kind,
    query: words.slice(1).join(" ").trim() || undefined,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true });
}
