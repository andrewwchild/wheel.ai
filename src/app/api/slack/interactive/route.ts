import { NextRequest, NextResponse, after } from "next/server";
import { parseContentKind, fulfillSlackContentRequest } from "@/lib/slack-content";
import { verifySlackSignature } from "@/lib/slack-verify";
import { findWorkspaceIdBySlackTeam, postSlackMessage } from "@/lib/slack";

// Slack needs a reply within 3s, so the write happens in after(). That work
// still counts against the function timeout.
export const maxDuration = 60;

type SlackAction = {
  action_id?: string;
  value?: string;
  selected_option?: { value?: string };
};

type InteractivePayload = {
  type?: string;
  team?: { id?: string };
  channel?: { id?: string };
  message?: { ts?: string; thread_ts?: string };
  actions?: SlackAction[];
};

function actionValue(action: SlackAction) {
  return action.selected_option?.value ?? action.value ?? "";
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (
    !verifySlackSignature(
      rawBody,
      request.headers.get("x-slack-request-timestamp"),
      request.headers.get("x-slack-signature"),
    )
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const params = new URLSearchParams(rawBody);
  const raw = params.get("payload");
  if (!raw) return NextResponse.json({ ok: true });

  const payload = JSON.parse(raw) as InteractivePayload;
  const action = payload.actions?.[0];
  const channelId = payload.channel?.id;
  if (!action || !channelId) return NextResponse.json({ ok: true });

  const [kindPart, featureId] = actionValue(action).split(":");
  const kind = parseContentKind(kindPart ?? "");
  if (!kind || !featureId) return NextResponse.json({ ok: true });

  const workspaceId = await findWorkspaceIdBySlackTeam(payload.team?.id);
  if (!workspaceId) return NextResponse.json({ ok: true });

  const threadTs = payload.message?.thread_ts ?? payload.message?.ts;

  after(
    fulfillSlackContentRequest({
      workspaceId,
      channelId,
      threadTs,
      kind,
      featureId,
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
