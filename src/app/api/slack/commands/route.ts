import { NextRequest, NextResponse } from "next/server";
import { fulfillSlackContentRequest, parseSlashText, slashHelpText } from "@/lib/slack-content";
import { verifySlackSignature } from "@/lib/slack-verify";
import { findWorkspaceIdBySlackTeam } from "@/lib/slack";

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

  void fulfillSlackContentRequest({
    workspaceId,
    channelId,
    kind: parsed.kind,
    query: parsed.query || undefined,
  }).catch(() => undefined);

  const label = parsed.kind === "faq" ? "FAQ / help article" : "sales collateral";
  return NextResponse.json({
    response_type: "ephemeral",
    text: `Writing ${label} now. I will post it in this channel so everyone can use it.`,
  });
}
