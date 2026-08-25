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

export async function runSync() {
  const id = await workspaceId();
  await requestIngest(id);
  revalidatePath("/features");
  revalidatePath("/settings");
}

export async function runShipAlerts() {
  const id = await workspaceId();
  await notifyUnnotifiedShippedFeatures(id);
  revalidatePath("/features");
  revalidatePath("/settings");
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
