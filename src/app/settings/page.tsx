import { getWorkspaceConnection } from "@/connectors";
import { isGitHubAppConfigured, listInstallationRepos } from "@/connectors/github";
import { isJiraConfigured } from "@/connectors/jira";
import { AppShell, requireSession } from "@/components/app-shell";
import { PendingButton } from "@/components/pending-button";
import { isSlackConfigured, listSlackChannels } from "@/lib/slack";
import { optionalEnv } from "@/lib/env";
import { runBriefing, runShipAlerts, runSync, saveJiraSite, saveSlackChannel } from "./actions";

// Sync and briefing run inline, past the default function timeout.
export const maxDuration = 60;

const primaryButton =
  "rounded-md bg-ink px-3 py-2 text-white disabled:opacity-60";
const secondaryButton =
  "rounded-md border border-stone-300 px-3 py-2 text-ink disabled:opacity-60";

function Card({
  title,
  children,
  connected,
  status,
}: {
  title: string;
  connected: boolean;
  status?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-stone-200 bg-paper-raised p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{title}</h2>
        <span className={`text-xs uppercase tracking-wide ${connected ? "text-accent" : "text-ink-muted"}`}>
          {status ?? (connected ? "Connected" : "Not connected")}
        </span>
      </div>
      <div className="mt-4 text-sm text-ink-muted">{children}</div>
    </section>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string; ran?: string }>;
}) {
  const session = await requireSession();
  const { connected, error, ran } = await searchParams;
  const [github, slack, jira] = await Promise.all([
    getWorkspaceConnection(session.workspaceId, "github"),
    getWorkspaceConnection(session.workspaceId, "slack"),
    getWorkspaceConnection(session.workspaceId, "jira"),
  ]);

  let repos: Array<{ fullName: string; htmlUrl: string }> = [];
  if (github) {
    try {
      repos = await listInstallationRepos(session.workspaceId);
    } catch {
      repos = [];
    }
  }

  let channels: Array<{ id: string; name: string }> = [];
  if (slack) {
    try {
      channels = await listSlackChannels(session.workspaceId);
    } catch {
      channels = [];
    }
  }

  const scheduled = Boolean(optionalEnv("INNGEST_EVENT_KEY"));

  const jiraSites = Array.isArray(jira?.metadata?.sites)
    ? (jira?.metadata?.sites as Array<{ id: string; name: string; url: string }>)
    : [];

  return (
    <AppShell>
      <h1 className="font-display text-4xl">Settings</h1>
      <p className="mt-2 text-ink-muted">Connect sources once per workspace. Tokens are encrypted at rest.</p>

      {error ? (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
      ) : null}
      {connected ? (
        <p className="mt-4 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
          Connected {connected}.
        </p>
      ) : null}
      {ran ? (
        <p className="mt-4 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">{ran}</p>
      ) : null}

      <div className="mt-8 grid gap-5">
        <Card title="GitHub" connected={Boolean(github)}>
          <p>
            Install the GitHub App on the product org or selected repos. Wheel reads releases and merged pull
            requests; it does not store git history.
          </p>
          {isGitHubAppConfigured() ? (
            <a
              href="/api/github/install"
              className="mt-4 inline-block rounded-md bg-ink px-3 py-2 text-white no-underline"
            >
              {github ? "Manage GitHub install" : "Install GitHub App"}
            </a>
          ) : (
            <p className="mt-3">Set GITHUB_APP_ID, GITHUB_APP_SLUG, and GITHUB_APP_PRIVATE_KEY.</p>
          )}
          {repos.length > 0 ? (
            <ul className="mt-4 space-y-1">
              {repos.map((repo) => (
                <li key={repo.fullName}>
                  <a href={repo.htmlUrl} target="_blank" rel="noreferrer">
                    {repo.fullName}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card title="Jira" connected={Boolean(jira)}>
          <p>OAuth into Jira Cloud so pipeline issues show up as in-flight and upcoming features.</p>
          {isJiraConfigured() ? (
            <a href="/api/jira/connect" className="mt-4 inline-block rounded-md bg-ink px-3 py-2 text-white no-underline">
              {jira ? "Reconnect Jira" : "Connect Jira"}
            </a>
          ) : (
            <p className="mt-3">Set JIRA_CLIENT_ID and JIRA_CLIENT_SECRET.</p>
          )}
          {jiraSites.length > 1 ? (
            <form action={saveJiraSite} className="mt-4 flex gap-2">
              <select
                name="cloudId"
                defaultValue={String(jira?.metadata?.cloudId ?? "")}
                className="rounded-md border border-stone-300 bg-white px-2 py-2"
              >
                {jiraSites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
              <button className="rounded-md border border-stone-300 px-3 py-2 text-ink">Save site</button>
            </form>
          ) : jira?.metadata?.siteName ? (
            <p className="mt-3">Site: {String(jira.metadata.siteName)}</p>
          ) : null}
        </Card>

        <Card title="Slack" connected={Boolean(slack)}>
          <p>
            Wheel posts to the selected channel when a feature ships (GitHub release or merged PR,
            and Jira issues that move to Done), and also posts the weekly demo/roadmap briefing.
            Invite the Wheel bot to that channel.
          </p>
          <p className="mt-3">
            From Slack, anyone can run <code className="text-ink">/wheel faq usage caps</code>,{" "}
            <code className="text-ink">/wheel collateral</code>, or press the buttons on a ship
            alert. Slack blocks slash commands inside threads, so in a thread mention the bot
            instead: <code className="text-ink">@Wheel collateral usage caps</code>. The write-up is
            posted as a thread comment so the whole team can use it, and it is saved to Content.
          </p>
          {isSlackConfigured() ? (
            <a href="/api/slack/install" className="mt-4 inline-block rounded-md bg-ink px-3 py-2 text-white no-underline">
              {slack ? "Reconnect Slack" : "Connect Slack"}
            </a>
          ) : (
            <p className="mt-3">Set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET.</p>
          )}
          {channels.length > 0 ? (
            <form action={saveSlackChannel} className="mt-4 flex gap-2">
              <select
                name="channelId"
                defaultValue={String(slack?.metadata?.channelId ?? "")}
                className="rounded-md border border-stone-300 bg-white px-2 py-2"
              >
                <option value="">Select a channel</option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    #{channel.name}
                  </option>
                ))}
              </select>
              <button className="rounded-md border border-stone-300 px-3 py-2 text-ink">Save channel</button>
            </form>
          ) : slack ? (
            <p className="mt-3">Connected. Invite the bot to a public channel, then refresh this page.</p>
          ) : null}
        </Card>

        <Card
          title="Jobs"
          connected={scheduled}
          status={scheduled ? "Scheduled" : "Manual runs"}
        >
          <p>
            {scheduled
              ? "Ingest runs every six hours and the briefing runs Mondays at 15:00 UTC. You can also run them now."
              : "No Inngest keys, so nothing is on a schedule yet. These buttons still work — they run immediately in the app."}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <form action={runSync}>
              <PendingButton className={primaryButton} pendingLabel="Syncing…">
                Sync sources now
              </PendingButton>
            </form>
            <form action={runShipAlerts}>
              <PendingButton className={secondaryButton} pendingLabel="Posting…">
                Post new shipped updates to Slack
              </PendingButton>
            </form>
            <form action={runBriefing}>
              <PendingButton className={secondaryButton} pendingLabel="Writing…">
                Generate briefing
              </PendingButton>
            </form>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
