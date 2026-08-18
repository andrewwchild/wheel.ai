import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { githubAppInstallUrl, isGitHubAppConfigured } from "@/connectors/github";

export async function GET() {
  const session = await auth();
  if (!session?.workspaceId) {
    return NextResponse.redirect(new URL("/login", process.env.APP_URL ?? "http://localhost:3000"));
  }
  if (!isGitHubAppConfigured()) {
    return NextResponse.redirect(new URL("/settings?error=github-app-not-configured", process.env.APP_URL ?? "http://localhost:3000"));
  }
  return NextResponse.redirect(githubAppInstallUrl());
}
