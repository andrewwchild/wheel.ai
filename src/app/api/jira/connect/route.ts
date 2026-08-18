import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { jiraAuthorizeUrl, isJiraConfigured } from "@/connectors/jira";
import { appUrl } from "@/lib/env";
import { createOAuthState } from "@/lib/oauth-state";

export async function GET() {
  const session = await auth();
  if (!session?.workspaceId) {
    return NextResponse.redirect(new URL("/login", appUrl()));
  }
  if (!isJiraConfigured()) {
    return NextResponse.redirect(new URL("/settings?error=jira-not-configured", appUrl()));
  }
  const state = await createOAuthState({ workspaceId: session.workspaceId });
  return NextResponse.redirect(jiraAuthorizeUrl(state));
}
