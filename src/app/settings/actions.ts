"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceConnection, upsertConnection } from "@/connectors";
import { requestBriefing, requestIngest } from "@/jobs/inngest";
import { auth } from "@/lib/auth";
import { notifyUnnotifiedShippedFeatures } from "@/lib/slack";

async function workspaceId() {
  const session = await auth();
  if (!session?.workspaceId) redirect("/login");
  return session.workspaceId;
}

function settingsRedirect(params: Record<string, string>) {
  redirect(`/settings?${new URLSearchParams(params).toString()}`);
}

export async function runSync() {
  const id = await workspaceId();
  let result: Awaited<ReturnType<typeof requestIngest>>;
  try {
    result = await requestIngest(id);
  } catch (error) {
    settingsRedirect({
      error: `Sync failed: ${error instanceof Error ? error.message : "unknown error"}`,
    });
    return;
  }
  revalidatePath("/features");

  if ("queued" in result) {
    settingsRedirect({ ran: "Sync queued with Inngest." });
    return;
  }
  const detail = result.errors.length > 0 ? ` Source errors: ${result.errors.join("; ")}` : "";
  settingsRedirect({
    ran: `Synced ${result.connections} source${result.connections === 1 ? "" : "s"} and saw ${result.count} feature${result.count === 1 ? "" : "s"}. Posted ${result.slackPosted} Slack update${result.slackPosted === 1 ? "" : "s"}.${detail}`,
  });
}

export async function runShipAlerts() {
  const id = await workspaceId();
  let posted = 0;
  try {
    const result = await notifyUnnotifiedShippedFeatures(id);
    posted = result.posted;
    if (result.skipped) {
      settingsRedirect({
        error:
          "Nothing to post. Either Slack has no channel selected, or every recent shipped feature was already announced.",
      });
      return;
    }
  } catch (error) {
    settingsRedirect({
      error: `Slack post failed: ${error instanceof Error ? error.message : "unknown error"}`,
    });
    return;
  }
  revalidatePath("/features");
  settingsRedirect({
    ran: `Posted ${posted} shipped update${posted === 1 ? "" : "s"} to Slack.`,
  });
}

export async function runBriefing() {
  const id = await workspaceId();
  const result = await requestBriefing(id, true);
  revalidatePath("/briefings");
  if ("briefingId" in result && result.briefingId) {
    redirect(`/briefings/${result.briefingId}`);
  }
  redirect("/briefings");
}

export async function saveSlackChannel(formData: FormData) {
  const id = await workspaceId();
  const channelId = String(formData.get("channelId") ?? "");
  if (!channelId) return;
  await upsertConnection({
    workspaceId: id,
    provider: "slack",
    metadata: { channelId },
  });
  revalidatePath("/settings");
}

export async function saveJiraSite(formData: FormData) {
  const id = await workspaceId();
  const cloudId = String(formData.get("cloudId") ?? "");
  if (!cloudId) return;
  const connection = await getWorkspaceConnection(id, "jira");
  const sites = Array.isArray(connection?.metadata?.sites)
    ? (connection.metadata.sites as Array<{ id: string; name: string; url: string }>)
    : [];
  const selected = sites.find((site) => site.id === cloudId);
  await upsertConnection({
    workspaceId: id,
    provider: "jira",
    metadata: {
      cloudId,
      siteName: selected?.name,
      siteUrl: selected?.url,
    },
  });
  revalidatePath("/settings");
}
