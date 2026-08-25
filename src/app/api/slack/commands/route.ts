import { NextRequest, NextResponse, after } from "next/server";
import { fulfillSlackContentRequest, parseSlashText, slashHelpText } from "@/lib/slack-content";
import { verifySlackSignature } from "@/lib/slack-verify";
import { findWorkspaceIdBySlackTeam, postSlackMessage } from "@/lib/slack";

// Slack needs a reply within 3s, so the write happens in after(). That work
// still counts against the function timeout.
export const maxDuration = 60;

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
  const channelId = params.get("channel_id");
  const teamId = params.get("team_id") ?? undefined;
  const parsed = parseSlashText(params.get("text") ?? "");

  if (parsed.help || !channelId) {
    return NextResponse.json({ response_type: "ephemeral", text: slashHelpText });
  }

  const workspaceId = await findWorkspaceIdBySlackTeam(teamId);
  if (!workspaceId) {
    return NextResponse.json({
      response_type: "ephemeral",
      text: "This Slack workspace is not connected to Wheel yet. Connect it from Wheel Settings.",
    });
  }

  after(
    fulfillSlackContentRequest({
      workspaceId,
      channelId,
      kind: parsed.kind,
      query: parsed.query,
    }).catch(async (error) => {
      await postSlackMessage(
        workspaceId,
        `I could not finish that write-up: ${error instanceof Error ? error.message : "unknown error"}`,
        undefined,
        { channelId },
      ).catch(() => undefined);
    }),
  );

  const label = parsed.kind === "faq" ? "FAQ / help article" : "sales collateral";
  return NextResponse.json({
    response_type: "ephemeral",
    text: `Writing ${label} now. I will post it in this channel so everyone can use it.`,
  });
}
