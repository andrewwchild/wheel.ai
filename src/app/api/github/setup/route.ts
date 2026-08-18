import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { upsertConnection } from "@/connectors";
import { appUrl } from "@/lib/env";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.workspaceId) {
    const login = new URL("/login", appUrl());
    login.searchParams.set("callbackUrl", request.url);
    return NextResponse.redirect(login);
  }

  const installationId = request.nextUrl.searchParams.get("installation_id");
  const setupAction = request.nextUrl.searchParams.get("setup_action");
  if (!installationId) {
    return NextResponse.redirect(new URL("/settings?error=missing-installation", appUrl()));
  }

  await upsertConnection({
    workspaceId: session.workspaceId,
    provider: "github",
    metadata: {
      installationId: Number(installationId),
      setupAction,
    },
  });

  return NextResponse.redirect(new URL("/settings?connected=github", appUrl()));
}
