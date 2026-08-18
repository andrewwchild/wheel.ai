import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createOAuthState } from "@/lib/oauth-state";
import { isSlackConfigured, slackAuthorizeUrl } from "@/lib/slack";
import { appUrl } from "@/lib/env";

export async function GET() {
  const session = await auth();
  if (!session?.workspaceId) {
    return NextResponse.redirect(new URL("/login", appUrl()));
  }
  if (!isSlackConfigured()) {
    return NextResponse.redirect(new URL("/settings?error=slack-not-configured", appUrl()));
  }
  const state = await createOAuthState({ workspaceId: session.workspaceId });
  return NextResponse.redirect(slackAuthorizeUrl(state));
}
