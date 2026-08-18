import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { upsertConnection } from "@/connectors";
import { exchangeJiraCode, listJiraSites } from "@/connectors/jira";
import { appUrl } from "@/lib/env";
import { consumeOAuthState } from "@/lib/oauth-state";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.workspaceId) {
    return NextResponse.redirect(new URL("/login", appUrl()));
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const saved = await consumeOAuthState(state);
  if (!code || !saved) {
    return NextResponse.redirect(new URL("/settings?error=jira-oauth", appUrl()));
  }

  const tokens = await exchangeJiraCode(code);
  const sites = await listJiraSites(tokens.access_token);
  const selected = sites[0];

  await upsertConnection({
    workspaceId: session.workspaceId,
    provider: "jira",
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    metadata: {
      expiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      sites,
      cloudId: selected?.id,
      siteName: selected?.name,
      siteUrl: selected?.url,
    },
  });

  return NextResponse.redirect(new URL("/settings?connected=jira", appUrl()));
}
