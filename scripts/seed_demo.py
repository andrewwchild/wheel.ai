#!/usr/bin/env python3
"""Load the Northloop demo workspace into any Postgres DATABASE_URL."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "northloop-demo.json"

MIGRATE_SQL = """
alter table features add column if not exists audience text not null default 'sales';
create index if not exists features_workspace_audience_idx on features (workspace_id, audience);
"""


def load_catalog() -> dict:
    return json.loads(CATALOG.read_text())


def utc_days_ago(days: int | None) -> datetime | None:
    if days is None:
        return None
    return datetime.now(timezone.utc) - timedelta(days=days)


def row_id(row) -> str:
    if row is None:
        raise RuntimeError("expected a database row")
    if isinstance(row, dict):
        return str(row["id"])
    return str(row[0])


def seed_demo(conn) -> str:
    from psycopg.types.json import Json

    catalog = load_catalog()
    workspace = catalog["workspace"]
    user = catalog["user"]
    conn.execute("alter table features add column if not exists audience text not null default 'sales'")
    conn.execute(
        "create index if not exists features_workspace_audience_idx on features (workspace_id, audience)"
    )

    conn.execute(
        """
        insert into workspaces (name, slug)
        values (%(name)s, %(slug)s)
        on conflict (slug) do update set name = excluded.name, updated_at = now()
        """,
        workspace,
    )
    workspace_id = row_id(
        conn.execute(
            "select id from workspaces where slug = %(slug)s",
            {"slug": workspace["slug"]},
        ).fetchone()
    )

    conn.execute(
        """
        insert into users (email, name)
        values (%(email)s, %(name)s)
        on conflict (email) do update set name = excluded.name, updated_at = now()
        """,
        user,
    )
    user_id = row_id(
        conn.execute(
            "select id from users where email = %(email)s",
            {"email": user["email"]},
        ).fetchone()
    )

    conn.execute(
        """
        insert into workspace_members (workspace_id, user_id, role)
        values (%(workspace_id)s, %(user_id)s, 'owner')
        on conflict (workspace_id, user_id) do nothing
        """,
        {"workspace_id": workspace_id, "user_id": user_id},
    )

    conn.execute("delete from features where workspace_id = %(id)s and external_id like 'sample:%%'", {"id": workspace_id})
    conn.execute("delete from features where external_id like 'sample:%'")
    conn.execute(
        """
        delete from workspaces w
        where w.slug = 'local'
          and not exists (select 1 from features f where f.workspace_id = w.id)
        """
    )

    for connection in catalog["connections"]:
        conn.execute(
            """
            insert into connections (workspace_id, provider, metadata)
            values (%(workspace_id)s, %(provider)s, %(metadata)s)
            on conflict (workspace_id, provider) do update
              set metadata = case
                when connections.encrypted_access_token is not null then connections.metadata
                else excluded.metadata
              end,
              updated_at = now()
            """,
            {
                "workspace_id": workspace_id,
                "provider": connection["provider"],
                "metadata": Json(connection["metadata"]),
            },
        )

    for feature in catalog["features"]:
        shipped_at = utc_days_ago(feature.get("daysAgo"))
        if feature.get("notifySlack"):
            slack_at = None
        else:
            slack_at = shipped_at if feature["status"] == "shipped" and (feature.get("daysAgo") or 99) <= 21 else None
        conn.execute(
            """
            insert into features (
              workspace_id, source, external_id, title, summary, status, audience,
              source_url, shipped_at, talking_points, raw, last_seen_at, slack_notified_at, updated_at
            )
            values (
              %(workspace_id)s, %(source)s, %(external_id)s, %(title)s, %(summary)s, %(status)s, %(audience)s,
              %(source_url)s, %(shipped_at)s, %(talking_points)s, %(raw)s, now(), %(slack_notified_at)s, now()
            )
            on conflict (workspace_id, source, external_id) do update set
              title = excluded.title,
              summary = excluded.summary,
              status = excluded.status,
              audience = excluded.audience,
              source_url = excluded.source_url,
              shipped_at = excluded.shipped_at,
              talking_points = excluded.talking_points,
              raw = excluded.raw,
              last_seen_at = now(),
              slack_notified_at = coalesce(features.slack_notified_at, excluded.slack_notified_at),
              updated_at = now()
            """,
            {
                "workspace_id": workspace_id,
                "source": feature["source"],
                "external_id": feature["externalId"],
                "title": feature["title"],
                "summary": feature["summary"],
                "status": feature["status"],
                "audience": feature["audience"],
                "source_url": feature.get("sourceUrl"),
                "shipped_at": shipped_at,
                "talking_points": feature.get("talkingPoints"),
                "raw": Json({"demo": True, "company": "Northloop", "audience": feature["audience"]}),
                "slack_notified_at": slack_at,
            },
        )

    conn.execute(
        """
        delete from briefings
        where workspace_id = %(id)s
          and (payload->>'demo') = 'true'
        """,
        {"id": workspace_id},
    )
    for briefing in catalog["briefings"]:
        period_end = utc_days_ago(briefing["daysAgo"]) or datetime.now(timezone.utc)
        period_start = period_end - timedelta(days=briefing.get("periodDays", 7))
        payload = {
            "demo": True,
            "intro": briefing["intro"],
            "shipped": [
                {
                    "title": item["title"],
                    "talkingPoint": item["talkingPoint"],
                    "url": item.get("url"),
                    "source": item.get("source"),
                    "status": item.get("status"),
                }
                for item in briefing["shipped"]
            ],
            "inProgress": [
                {
                    "title": item["title"],
                    "talkingPoint": item["talkingPoint"],
                    "url": item.get("url"),
                    "source": item.get("source"),
                    "status": item.get("status"),
                }
                for item in briefing["inProgress"]
            ],
            "upcoming": [
                {
                    "title": item["title"],
                    "talkingPoint": item["talkingPoint"],
                    "url": item.get("url"),
                    "source": item.get("source"),
                    "status": item.get("status"),
                }
                for item in briefing["upcoming"]
            ],
        }
        body = [f"# {briefing['title']}", "", briefing["intro"], "", "## Demo-ready", ""]
        for item in briefing["shipped"]:
            body.append(f"- **{item['title']}** — {item['talkingPoint']}")
        body += ["", "## In flight", ""]
        for item in briefing["inProgress"]:
            body.append(f"- **{item['title']}** — {item['talkingPoint']}")
        body += ["", "## Coming soon", ""]
        for item in briefing["upcoming"]:
            body.append(f"- **{item['title']}** — {item['talkingPoint']}")
        conn.execute(
            """
            insert into briefings (
              workspace_id, title, body_markdown, payload, period_start, period_end
            )
            values (%(workspace_id)s, %(title)s, %(body)s, %(payload)s, %(start)s, %(end)s)
            """,
            {
                "workspace_id": workspace_id,
                "title": briefing["title"],
                "body": "\n".join(body),
                "payload": Json(payload),
                "start": period_start,
                "end": period_end,
            },
        )

    return str(workspace_id)


def main() -> None:
    from dotenv import load_dotenv
    import psycopg
    from psycopg.rows import dict_row

    load_dotenv(ROOT / ".env.local")
    load_dotenv(ROOT / ".env")
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is not set", file=sys.stderr)
        sys.exit(1)
    with psycopg.connect(url, autocommit=True, row_factory=dict_row) as conn:
        workspace_id = seed_demo(conn)
        counts = conn.execute(
            """
            select audience, status, count(*)::int as n
            from features
            where workspace_id = %(id)s
            group by 1, 2
            order by 1, 2
            """,
            {"id": workspace_id},
        ).fetchall()
    print(f"Seeded Northloop workspace {workspace_id}")
    for row in counts:
        audience = row["audience"] if isinstance(row, dict) else row[0]
        status = row["status"] if isinstance(row, dict) else row[1]
        n = row["n"] if isinstance(row, dict) else row[2]
        print(f"  {audience:9} {status:13} {n}")


if __name__ == "__main__":
    main()
