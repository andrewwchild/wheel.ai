# Wheel

Wheel is a standalone product for **feature intel**: what just shipped, what is in flight, and what is coming next. It is meant to be used in demos and near-term roadmap conversations.

It is a web app plus Slack briefings. It is not a Cursor automation and does not require a Cursor account to run.

## What it does

- Ingests **shipped** work from a GitHub App install (releases, then merged PRs to the default branch, then changelog headings if there are no releases).
- Ingests **pipeline** work from Jira Cloud (in-progress and upcoming issues).
- Stores a normalized feature list per workspace.
- Generates a briefing (demo-ready / in flight / coming soon) and can post it to Slack.
- Posts a Slack update for **each newly shipped feature** (merged PR, GitHub release, or Jira Done). The weekly briefing is a separate digest.

The first workspace is created automatically on first GitHub login. The data model is multi-tenant from day one; billing and invites are not included yet.

## Stack

- Next.js app router
- Postgres (Neon, Supabase, or any Postgres)
- Auth.js with GitHub login
- Inngest for scheduled ingest and weekly briefings
- Anthropic or OpenAI for briefing synthesis

## Local setup

1. Create a Postgres database and copy `.env.example` to `.env.local`.
2. Generate secrets:

```bash
openssl rand -base64 32   # AUTH_SECRET
openssl rand -hex 32      # TOKEN_ENCRYPTION_KEY
```

3. Install dependencies and push the schema:

```bash
npm install
npx drizzle-kit push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Scheduled jobs also need the [Inngest Dev Server](https://www.inngest.com/docs/dev-server) pointed at `/api/inngest`. Without Inngest keys, **Sync sources now** and **Generate briefing** still run in-process from Settings.

## Integrations to create

Use your public `APP_URL` (local example: `http://localhost:3000`).

### GitHub OAuth app (sign-in only)

- Homepage: `APP_URL`
- Callback: `APP_URL/api/auth/callback/github`
- Set `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`

### GitHub App (repo ingest)

Create a GitHub App with permission to read contents, metadata, pull requests, and repository administration is **not** required. Read access to contents, pull requests, and metadata is enough.

- Setup URL: `APP_URL/api/github/setup`
- Webhook URL: `APP_URL/api/github/webhook`
- Subscribe to `installation`, `installation_repositories`, `pull_request`, `release`, `push`
- Set `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET`

Users install the app on the product org or selected repos from Settings. Wheel never hardcodes a repository name.

### Slack app

- Redirect URL: `APP_URL/api/slack/callback`
- Bot scopes: `channels:read`, `groups:read`, `channels:join`, `chat:write`
- Events URL (optional url verification): `APP_URL/api/slack/events`
- Set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`

Invite the bot to the briefing channel after connecting.

### Jira Cloud OAuth 2.0 (3LO)

From [developer.atlassian.com](https://developer.atlassian.com):

- Callback: `APP_URL/api/jira/callback`
- Scopes: `read:jira-work`, `read:jira-user`, `offline_access`
- Set `JIRA_CLIENT_ID` and `JIRA_CLIENT_SECRET`

### LLM (optional but recommended)

- `LLM_PROVIDER=anthropic` or `openai`
- `LLM_API_KEY=...`
- Optional `LLM_MODEL`

Without a key, briefings are a structured fallback from the stored features.

### Inngest (production schedules)

- Serve path: `APP_URL/api/inngest`
- Set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`

Default schedules:

- Ingest every 6 hours
- Briefing every Monday at 15:00 UTC

## Deploy

Any Node host that can run Next.js works. A typical dogfood setup is Vercel + Neon Postgres + Inngest Cloud. Set the same env vars in the host. After first deploy, update every OAuth/App callback URL to the production `APP_URL`.

## Repo layout

- `src/app` — dashboard, briefings, settings, OAuth callbacks
- `src/connectors` — GitHub and Jira ingest behind a shared feature interface
- `src/jobs` — Inngest functions and in-process fallbacks
- `src/db` — Drizzle schema
- `src/lib` — auth, encryption, Slack, LLM, briefing assembly
