import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { upsertConnection } from "@/connectors";
import { appUrl } from "@/lib/env";
import { consumeOAuthState } from "@/lib/oauth-state";
import { exchangeSlackCode } from "@/lib/slack";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.workspaceId) {
    return NextResponse.redirect(new URL("/login", appUrl()));
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const saved = await consumeOAuthState(state);
  if (!code || !saved) {
    return NextResponse.redirect(new URL("/settings?error=slack-oauth", appUrl()));
  }

  const result = await exchangeSlackCode(code);
  await upsertConnection({
    workspaceId: session.workspaceId,
    provider: "slack",
    accessToken: result.access_token,
    metadata: {
      teamId: result.team?.id,
      teamName: result.team?.name,
      channelId: result.incoming_webhook?.channel_id,
    },
  });

  return NextResponse.redirect(new URL("/settings?connected=slack", appUrl()));
}
