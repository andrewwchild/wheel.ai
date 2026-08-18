import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { connections } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/encryption";
import { appUrl, optionalEnv, requireEnv } from "@/lib/env";
import type { NormalizedFeature, SourceConnector } from "./types";

type JiraSite = { id: string; name: string; url: string };

type JiraIssue = {
  id: string;
  key: string;
  fields: {
    summary: string;
    description?: unknown;
    status?: { name?: string; statusCategory?: { key?: string; name?: string } };
    issuetype?: { name?: string };
    updated?: string;
    resolutiondate?: string | null;
    duedate?: string | null;
    fixVersions?: Array<{ name?: string; released?: boolean; releaseDate?: string }>;
  };
};

export function isJiraConfigured() {
  return Boolean(optionalEnv("JIRA_CLIENT_ID") && optionalEnv("JIRA_CLIENT_SECRET"));
}

export function jiraAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    audience: "api.atlassian.com",
    client_id: requireEnv("JIRA_CLIENT_ID"),
    scope: "read:jira-work read:jira-user offline_access",
    redirect_uri: `${appUrl()}/api/jira/callback`,
    state,
    response_type: "code",
    prompt: "consent",
  });
  return `https://auth.atlassian.com/authorize?${params.toString()}`;
}

export async function exchangeJiraCode(code: string) {
  const response = await fetch("https://auth.atlassian.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: requireEnv("JIRA_CLIENT_ID"),
      client_secret: requireEnv("JIRA_CLIENT_SECRET"),
      code,
      redirect_uri: `${appUrl()}/api/jira/callback`,
    }),
  });
  if (!response.ok) {
    throw new Error(`Jira token exchange failed: ${await response.text()}`);
  }
  return (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
}

export async function refreshJiraToken(refreshToken: string) {
  const response = await fetch("https://auth.atlassian.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: requireEnv("JIRA_CLIENT_ID"),
      client_secret: requireEnv("JIRA_CLIENT_SECRET"),
      refresh_token: refreshToken,
    }),
  });
  if (!response.ok) {
    throw new Error(`Jira token refresh failed: ${await response.text()}`);
  }
  return (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
}

export async function listJiraSites(accessToken: string): Promise<JiraSite[]> {
  const response = await fetch("https://api.atlassian.com/oauth/token/accessible-resources", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Jira site list failed: ${await response.text()}`);
  }
  return (await response.json()) as JiraSite[];
}

async function getJiraAccessToken(workspaceId: string) {
  const db = getDb();
  const connection = await db.query.connections.findFirst({
    where: and(eq(connections.workspaceId, workspaceId), eq(connections.provider, "jira")),
  });
  if (!connection?.encryptedAccessToken) {
    throw new Error("Jira is not connected for this workspace");
  }

  const expiresAt = typeof connection.metadata?.expiresAt === "string" ? Date.parse(connection.metadata.expiresAt) : 0;
  if (expiresAt && expiresAt > Date.now() + 60_000) {
    return {
      token: decryptSecret(connection.encryptedAccessToken),
      cloudId: String(connection.metadata?.cloudId ?? ""),
      siteUrl: String(connection.metadata?.siteUrl ?? ""),
    };
  }

  if (!connection.encryptedRefreshToken) {
    return {
      token: decryptSecret(connection.encryptedAccessToken),
      cloudId: String(connection.metadata?.cloudId ?? ""),
      siteUrl: String(connection.metadata?.siteUrl ?? ""),
    };
  }

  const refreshed = await refreshJiraToken(decryptSecret(connection.encryptedRefreshToken));
  await db
    .update(connections)
    .set({
      encryptedAccessToken: encryptSecret(refreshed.access_token),
      encryptedRefreshToken: refreshed.refresh_token
        ? encryptSecret(refreshed.refresh_token)
        : connection.encryptedRefreshToken,
      metadata: {
        ...connection.metadata,
        expiresAt: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
      },
      updatedAt: new Date(),
    })
    .where(eq(connections.id, connection.id));

  return {
    token: refreshed.access_token,
    cloudId: String(connection.metadata?.cloudId ?? ""),
    siteUrl: String(connection.metadata?.siteUrl ?? ""),
  };
}

function mapJiraStatus(issue: JiraIssue): NormalizedFeature["status"] {
  const category = issue.fields.status?.statusCategory?.key;
  const unreleasedFix = (issue.fields.fixVersions ?? []).some((version) => version.released === false);
  if (category === "done") return "shipped";
  if (category === "indeterminate") return "in_progress";
  if (unreleasedFix) return "upcoming";
  return "upcoming";
}

function textFromAdf(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  const walk = (node: unknown): string => {
    if (!node || typeof node !== "object") return "";
    const record = node as { text?: string; content?: unknown[] };
    const self = record.text ?? "";
    const children = Array.isArray(record.content) ? record.content.map(walk).join(" ") : "";
    return `${self} ${children}`.trim();
  };
  return walk(value);
}

export const jiraConnector: SourceConnector = {
  provider: "jira",
  async ingest(workspaceId, since) {
    const { token, cloudId, siteUrl } = await getJiraAccessToken(workspaceId);
    if (!cloudId) {
      throw new Error("Jira site is not selected for this workspace");
    }

    const jql = `updated >= "${since.toISOString().slice(0, 10)}" ORDER BY updated DESC`;
    const items: NormalizedFeature[] = [];
    let nextPageToken: string | undefined;

    for (let page = 0; page < 10; page += 1) {
      const response = await fetch(`https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3/search/jql`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jql,
          maxResults: 50,
          nextPageToken,
          fields: ["summary", "description", "status", "issuetype", "updated", "resolutiondate", "duedate", "fixVersions"],
        }),
      });
      if (!response.ok) {
        throw new Error(`Jira search failed: ${await response.text()}`);
      }
      const data = (await response.json()) as { issues?: JiraIssue[]; nextPageToken?: string; isLast?: boolean };
      for (const issue of data.issues ?? []) {
        const status = mapJiraStatus(issue);
        const description = textFromAdf(issue.fields.description).slice(0, 2000);
        const shippedAt =
          status === "shipped" && issue.fields.resolutiondate
            ? new Date(issue.fields.resolutiondate)
            : null;
        items.push({
          source: "jira",
          externalId: issue.key,
          title: `${issue.key}: ${issue.fields.summary}`,
          summary: description || issue.fields.status?.name || "Jira issue",
          status,
          sourceUrl: siteUrl ? `${siteUrl.replace(/\/$/, "")}/browse/${issue.key}` : null,
          shippedAt,
          talkingPoints: [
            issue.fields.issuetype?.name,
            issue.fields.status?.name,
            issue.fields.fixVersions?.map((version) => version.name).filter(Boolean).join(", "),
          ]
            .filter(Boolean)
            .join(" · "),
          raw: {
            key: issue.key,
            status: issue.fields.status?.name,
            statusCategory: issue.fields.status?.statusCategory?.key,
            type: issue.fields.issuetype?.name,
          },
        });
      }
      if (data.isLast || !data.nextPageToken) break;
      nextPageToken = data.nextPageToken;
    }

    return items;
  },
};
