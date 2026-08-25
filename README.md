# Wheel

Wheel is a standalone product for **feature intel**: what just shipped, what is in flight, and what is coming next. It is meant to be used in demos and near-term roadmap conversations.

It is a web app plus Slack briefings. It is not a Cursor automation and does not require a Cursor account to run.

## What it does

- Ingests **shipped** work from a GitHub App install (releases, then merged PRs to the default branch, then changelog headings if there are no releases).
- Ingests **pipeline** work from Jira Cloud (in-progress and upcoming issues).
- Stores a normalized feature list per workspace.
- Generates a briefing (demo-ready / in flight / coming soon) and can post it to Slack.
- Posts a Slack update for **each newly shipped feature** (merged PR, GitHub release, or Jira Done). The weekly briefing is a separate digest.
- Turns a feature into a **FAQ / help article** or **sales one-pager** so AEs stay current without waiting on eng or product marketing.

The first workspace is created automatically on first GitHub login. The data model is multi-tenant from day one; billing and invites are not included yet.

## Stack

- Next.js app router
- Postgres (Neon, Supabase, or any Postgres)
- Auth.js with GitHub login
- Streamlit console for browsing features and briefings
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

## Streamlit console

A Streamlit UI reads the same Postgres database for demos and browsing. It does not replace OAuth or Settings in the Next.js app.

```bash
cd streamlit
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
```

It uses `DATABASE_URL` from the environment or repo-root `.env.local`. If that database is unreachable (the default placeholder URL is), Streamlit starts a local Postgres in `.wheel-pg`, writes the working URL into `.env.local`, and seeds a sample workspace.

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
- Bot scopes: `channels:read`, `groups:read`, `channels:join`, `chat:write`, `commands`, `app_mentions:read`
- Events URL: `APP_URL/api/slack/events`, subscribe to `app_mention`
- Interactivity Request URL: `APP_URL/api/slack/interactive`
- Slash command `/wheel` → `APP_URL/api/slack/commands`
- Set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`

Invite the bot to the briefing channel after connecting.

From Slack, anyone in the channel can ask for enablement:

- `/wheel faq usage caps` or `/wheel collateral slack bot`
- `@Wheel faq budget caps`
- **Create FAQ / help article** and **Create sales collateral** buttons on each ship alert

The write-up is posted as a **thread reply in the channel**, not a private message, so the whole team can read and reuse it. It is also saved to the **Content** library in the web app.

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

### Inngest (optional, for scheduled runs)

Without Inngest keys, nothing runs on a schedule. Sync, ship alerts, and briefings
run inline when triggered from Settings, from Slack, or from the UI. That is the
supported setup for demos.

To put jobs on a schedule instead:

- Serve path: `APP_URL/api/inngest`
- Set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`

Default schedules once keys are present:

- Ingest every 6 hours
- Briefing every Monday at 15:00 UTC

## Demo data (Northloop)

The seeded tenant is **Northloop**, a fast-growing usage-billing / quoting company. Features are split:

- **Sales & GTM** (default): deal rooms, quotes, Salesforce, AE workflows, expansion signals
- **Internal**: databases, CI, observability, compliance, warehouse work — kept out of the sales talk track

```bash
# Local (uses DATABASE_URL from .env.local, or Streamlit's embedded Postgres)
python3 scripts/seed_demo.py

# Streamlit will also seed Northloop the first time it starts embedded Postgres
cd streamlit && source .venv/bin/activate && streamlit run app.py
```

Demo login (Next.js): set `DEMO_PASSWORD` in `.env.local`, open `/login`, and enter that password. You land in the Northloop workspace. Default password in `.env.example` is `northloop`.

## Deploy

You do not have to run this on your laptop. Two hosted paths:

### Docker (any VM, Railway, Fly, Render)

```bash
docker compose up --build
```

- App: http://localhost:3000 (or your host's port 3000)
- Streamlit: http://localhost:8501
- Login password: `northloop`

On a cloud host, set `APP_URL` to the public HTTPS URL and change `AUTH_SECRET`, `DEMO_PASSWORD`, and `TOKEN_ENCRYPTION_KEY`.

### Vercel + Neon

1. Create a Neon Postgres database.
2. Set the same env vars as `.env.example` in Vercel, including `DATABASE_URL` and `DEMO_PASSWORD`.
3. Deploy the Next.js app.
4. From your machine (or a one-off job):

```bash
DATABASE_URL='postgres://...neon...' python3 scripts/seed_demo.py
```

Point Streamlit Community Cloud at `streamlit/app.py` with the same `DATABASE_URL` if you want the operator console hosted too.

After first deploy, update OAuth callback URLs only if you also enable GitHub login. The demo password login does not need GitHub.

## Repo layout

- `src/app` — dashboard, briefings, settings, OAuth callbacks
- `src/connectors` — GitHub and Jira ingest behind a shared feature interface
- `src/jobs` — Inngest functions and in-process fallbacks
- `src/db` — Drizzle schema
- `src/lib` — auth, encryption, Slack, LLM, briefing assembly
- `streamlit` — operator/demo console over the same database
