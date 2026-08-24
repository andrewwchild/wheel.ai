from __future__ import annotations

from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[1]
PGDATA = ROOT / ".wheel-pg"
ENV_LOCAL = ROOT / ".env.local"

SCHEMA_SQL = """
create table if not exists users (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  email text not null unique,
  name text,
  image text,
  github_user_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists workspaces (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists workspace_members (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null default 'member',
  created_at timestamptz not null default now()
);
create unique index if not exists workspace_members_workspace_user_idx
  on workspace_members (workspace_id, user_id);

create table if not exists connections (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,
  encrypted_access_token text,
  encrypted_refresh_token text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists connections_workspace_provider_idx
  on connections (workspace_id, provider);
create index if not exists connections_provider_idx on connections (provider);

create table if not exists features (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source text not null,
  external_id text not null,
  title text not null,
  summary text,
  status text not null,
  audience text not null default 'sales',
  source_url text,
  shipped_at timestamptz,
  talking_points text,
  raw jsonb,
  last_seen_at timestamptz not null default now(),
  slack_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists features_workspace_source_external_idx
  on features (workspace_id, source, external_id);
create index if not exists features_workspace_status_idx
  on features (workspace_id, status);

create table if not exists briefings (
  id uuid primary key default (md5(random()::text || clock_timestamp()::text)::uuid),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  body_markdown text not null,
  payload jsonb not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  slack_channel_id text,
  slack_message_ts text,
  created_at timestamptz not null default now()
);
create index if not exists briefings_workspace_created_idx
  on briefings (workspace_id, created_at);
"""


def write_database_url(uri: str) -> None:
    lines: list[str] = []
    replaced = False
    if ENV_LOCAL.exists():
        for line in ENV_LOCAL.read_text().splitlines():
            if line.startswith("DATABASE_URL="):
                lines.append(f"DATABASE_URL={uri}")
                replaced = True
            else:
                lines.append(line)
    if not replaced:
        lines.append(f"DATABASE_URL={uri}")
    ENV_LOCAL.write_text("\n".join(lines) + "\n")


def run_sql(conn: psycopg.Connection, script: str) -> None:
    statements = [part.strip() for part in script.split(";") if part.strip()]
    for statement in statements:
        conn.execute(statement)


def ensure_local_database() -> str:
    import importlib.util

    import pgembed

    PGDATA.mkdir(parents=True, exist_ok=True)
    server = pgembed.get_server(PGDATA.resolve(), cleanup_mode=None)
    uri = server.get_uri()
    spec = importlib.util.spec_from_file_location("seed_demo", ROOT / "scripts" / "seed_demo.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("Could not load scripts/seed_demo.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with psycopg.connect(uri, autocommit=True) as conn:
        run_sql(conn, SCHEMA_SQL)
        conn.execute("alter table features add column if not exists audience text not null default 'sales'")
        module.seed_demo(conn)
    write_database_url(uri)
    return uri
