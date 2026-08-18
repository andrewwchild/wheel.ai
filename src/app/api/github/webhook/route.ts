import { NextRequest, NextResponse } from "next/server";
import { verify } from "@octokit/webhooks-methods";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { connections } from "@/db/schema";
import { ingestWorkspace } from "@/connectors";
import { optionalEnv } from "@/lib/env";

export async function POST(request: NextRequest) {
  const secret = optionalEnv("GITHUB_APP_WEBHOOK_SECRET");
  const payload = await request.text();
  if (secret) {
    const signature = request.headers.get("x-hub-signature-256");
    if (!signature || !(await verify(secret, payload, signature))) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  const event = request.headers.get("x-github-event");
  const body = JSON.parse(payload) as {
    action?: string;
    ref?: string;
    installation?: { id?: number };
    pull_request?: { merged?: boolean };
    release?: { draft?: boolean };
    repository?: { default_branch?: string };
  };

  const installationId = body.installation?.id;
  if (!installationId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const db = getDb();
  const all = await db.query.connections.findMany({
    where: eq(connections.provider, "github"),
  });
  const match = all.find((connection) => Number(connection.metadata?.installationId) === installationId);
  if (!match) {
    return NextResponse.json({ ok: true, unmatched: true });
  }

  const defaultBranch = body.repository?.default_branch ?? "main";
  const isDefaultBranchPush = event === "push" && body.ref === `refs/heads/${defaultBranch}`;
  const shouldIngest =
    event === "installation" ||
    event === "installation_repositories" ||
    event === "release" ||
    isDefaultBranchPush ||
    (event === "pull_request" && body.action === "closed" && body.pull_request?.merged);

  if (shouldIngest) {
    await ingestWorkspace(match.workspaceId);
  }

  return NextResponse.json({ ok: true, ingested: Boolean(shouldIngest) });
}
