import { NextRequest, NextResponse, after } from "next/server";
import { fulfillSlackContentRequest, parseContentRequest } from "@/lib/slack-content";
import { verifySlackSignature } from "@/lib/slack-verify";
import { findWorkspaceIdBySlackTeam, postSlackMessage } from "@/lib/slack";

// Slack needs a reply within 3s, so the write happens in after(). That work
// still counts against the function timeout.
export const maxDuration = 60;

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
  "Mention me with `faq <feature>` or `collateral <feature>` and I will post the write-up right here in this thread.";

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
  const parsed = parseContentRequest(event.text ?? "");

  if (!parsed) {
    after(
      postSlackMessage(workspaceId, helpText, undefined, { channelId, threadTs }).catch(
        () => undefined,
      ),
    );
    return NextResponse.json({ ok: true });
  }

  after(
    fulfillSlackContentRequest({
      workspaceId,
      channelId,
      threadTs,
      kind: parsed.kind,
      query: parsed.query,
    }).catch(async (error) => {
      await postSlackMessage(
        workspaceId,
        `I could not finish that write-up: ${error instanceof Error ? error.message : "unknown error"}`,
        undefined,
        { channelId, threadTs },
      ).catch(() => undefined);
    }),
  );

  return NextResponse.json({ ok: true });
}
