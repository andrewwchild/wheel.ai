import { App } from "@octokit/app";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { connections } from "@/db/schema";
import { optionalEnv, requireEnv } from "@/lib/env";
import type { NormalizedFeature, SourceConnector } from "./types";

function normalizePrivateKey(value: string) {
  return value.replace(/\\n/g, "\n");
}

export function isGitHubAppConfigured() {
  return Boolean(
    optionalEnv("GITHUB_APP_ID") &&
      optionalEnv("GITHUB_APP_PRIVATE_KEY") &&
      optionalEnv("GITHUB_APP_SLUG"),
  );
}

export function githubAppInstallUrl() {
  const slug = requireEnv("GITHUB_APP_SLUG");
  return `https://github.com/apps/${slug}/installations/new`;
}

export function createGitHubApp() {
  return new App({
    appId: requireEnv("GITHUB_APP_ID"),
    privateKey: normalizePrivateKey(requireEnv("GITHUB_APP_PRIVATE_KEY")),
    webhooks: optionalEnv("GITHUB_APP_WEBHOOK_SECRET")
      ? { secret: requireEnv("GITHUB_APP_WEBHOOK_SECRET") }
      : undefined,
  });
}

async function getInstallationId(workspaceId: string) {
  const db = getDb();
  const github = await db.query.connections.findFirst({
    where: and(eq(connections.workspaceId, workspaceId), eq(connections.provider, "github")),
  });
  const installationId = github?.metadata?.installationId;
  if (typeof installationId !== "number" && typeof installationId !== "string") {
    throw new Error("GitHub App is not installed for this workspace");
  }
  return Number(installationId);
}

function skipPr(title: string, userLogin?: string | null) {
  const login = (userLogin ?? "").toLowerCase();
  if (login.includes("dependabot") || login.includes("renovate") || login.includes("github-actions")) {
    return true;
  }
  return /^(chore|deps|build|ci)(\(.+\))?:/i.test(title);
}

type GitHubOctokit = Awaited<ReturnType<ReturnType<typeof createGitHubApp>["getInstallationOctokit"]>>;

async function paged<T>(
  octokit: GitHubOctokit,
  route: string,
  params: Record<string, string | number>,
  perPage = 50,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= 8; page += 1) {
    const response = await octokit.request(route, { ...params, per_page: perPage, page });
    const batch = (Array.isArray(response.data) ? response.data : []) as T[];
    items.push(...batch);
    if (batch.length < perPage) break;
  }
  return items;
}

type Release = {
  id: number;
  name: string | null;
  tag_name: string;
  body: string | null;
  html_url: string;
  published_at: string | null;
  draft: boolean;
  prerelease: boolean;
};

type Pull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  merged_at: string | null;
  updated_at: string;
  user: { login: string } | null;
  base: { ref: string };
  labels: Array<string | { name?: string }>;
};

export const githubConnector: SourceConnector = {
  provider: "github",
  async ingest(workspaceId, since) {
    const app = createGitHubApp();
    const installationId = await getInstallationId(workspaceId);
    const items: NormalizedFeature[] = [];

    await app.eachRepository({ installationId }, async ({ octokit, repository }) => {
      const owner = repository.owner.login;
      const name = repository.name;
      const defaultBranch = repository.default_branch ?? "main";
      let hadReleases = false;

      const releases = await paged<Release>(octokit, "GET /repos/{owner}/{repo}/releases", {
        owner,
        repo: name,
      }, 30);

      for (const release of releases) {
        const published = release.published_at ? new Date(release.published_at) : null;
        if (published && published < since) continue;
        if (release.draft) continue;
        hadReleases = true;
        items.push({
          source: "github",
          externalId: `release:${owner}/${name}:${release.id}`,
          title: release.name || release.tag_name,
          summary: (release.body ?? "").slice(0, 2000) || `GitHub release ${release.tag_name}`,
          status: "shipped",
          sourceUrl: release.html_url,
          shippedAt: published,
          raw: {
            kind: "release",
            repo: `${owner}/${name}`,
            tag: release.tag_name,
            prerelease: release.prerelease,
          },
        });
      }

      const pulls = await paged<Pull>(octokit, "GET /repos/{owner}/{repo}/pulls", {
        owner,
        repo: name,
        state: "closed",
        sort: "updated",
        direction: "desc",
      });

      for (const pull of pulls) {
        if (!pull.merged_at) continue;
        const mergedAt = new Date(pull.merged_at);
        if (mergedAt < since) {
          if (new Date(pull.updated_at) < since) break;
          continue;
        }
        if (pull.base.ref !== defaultBranch) continue;
        if (skipPr(pull.title, pull.user?.login)) continue;
        const labels = (pull.labels ?? [])
          .map((label) => (typeof label === "string" ? label : label.name))
          .filter((label): label is string => Boolean(label));
        items.push({
          source: "github",
          externalId: `pr:${owner}/${name}:${pull.number}`,
          title: pull.title,
          summary: (pull.body ?? "").slice(0, 2000) || `Merged PR #${pull.number}`,
          status: "shipped",
          sourceUrl: pull.html_url,
          shippedAt: mergedAt,
          talkingPoints: labels.length ? `Labels: ${labels.join(", ")}` : null,
          raw: {
            kind: "pull_request",
            repo: `${owner}/${name}`,
            number: pull.number,
            labels,
            preferred: labels.some((label) =>
              /feature|enhancement|release-notes|user-facing/i.test(label),
            ),
          },
        });
      }

      if (!hadReleases) {
        try {
          const changelog = await octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
            owner,
            repo: name,
            path: "CHANGELOG.md",
          });
          const data = changelog.data as { type?: string; content?: string; html_url?: string };
          if (data.type === "file" && data.content) {
            const text = Buffer.from(data.content, "base64").toString("utf8");
            const heading = text.match(/^##?\s+(.+)$/m);
            if (heading) {
              items.push({
                source: "github",
                externalId: `changelog:${owner}/${name}:${heading[1]}`,
                title: heading[1].trim(),
                summary: `Latest CHANGELOG heading in ${owner}/${name}`,
                status: "shipped",
                sourceUrl: data.html_url,
                shippedAt: new Date(),
                raw: { kind: "changelog", repo: `${owner}/${name}` },
              });
            }
          }
        } catch {
          // No changelog in this repo.
        }
      }
    });

    return items;
  },
};

export async function listInstallationRepos(workspaceId: string) {
  const app = createGitHubApp();
  const installationId = await getInstallationId(workspaceId);
  const repos: Array<{ fullName: string; defaultBranch: string; private: boolean; htmlUrl: string }> = [];
  await app.eachRepository({ installationId }, async ({ repository }) => {
    repos.push({
      fullName: repository.full_name,
      defaultBranch: repository.default_branch,
      private: repository.private,
      htmlUrl: repository.html_url,
    });
  });
  return repos;
}
