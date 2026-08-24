from __future__ import annotations

import html as html_lib
import json
import os
from pathlib import Path

import pandas as pd
import psycopg
from psycopg.rows import dict_row
import streamlit as st
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env.local")
load_dotenv(ROOT / ".env")

STATUS_LABELS = {
    "shipped": "Shipped",
    "in_progress": "In flight",
    "upcoming": "Upcoming",
}
PAGES = ["Overview", "Features", "Demo notes", "Briefings", "Connections"]

st.set_page_config(
    page_title="Wheel",
    page_icon="⬡",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
    <style>
      @import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap");

      html, body, [class*="css"] {
        font-family: "Inter", "Helvetica Neue", sans-serif;
        color: #131313;
      }
      .stApp { background: #f4f4f5; }
      .block-container { padding-top: 1.25rem; max-width: 1180px; }
      div[data-testid="stHeader"] { background: transparent; }
      h1, h2, h3 {
        font-family: "Inter", "Helvetica Neue", sans-serif;
        font-weight: 500;
        letter-spacing: -0.03em;
        color: #131313;
      }
      h1 { line-height: 1; }
      .brand-lockup { display: flex; align-items: center; gap: 14px; margin-bottom: 4px; }
      .brand-mark {
        width: 36px; height: 36px; flex: none;
      }
      .brand-kicker {
        font-size: 13px; font-weight: 500; letter-spacing: 0.12em;
        text-transform: uppercase; color: #6b6b76;
      }
      .brand-title { font-size: 40px; line-height: 44px; font-weight: 500; margin: 0; }
      .brand-sub { color: #6b6b76; font-size: 15px; line-height: 24px; margin-top: 8px; }

      .metric-tile {
        background: #fff;
        border-radius: 20px;
        padding: 22px 22px 18px;
        box-shadow: rgba(0,0,0,0.1) 0px 4px 8px 0px;
        border: 1px solid transparent;
        min-height: 132px;
      }
      .tile-kicker {
        font-size: 12px; font-weight: 500; letter-spacing: 0.1em;
        text-transform: uppercase; color: #6b6b76;
      }
      .tile-value { font-size: 40px; line-height: 40px; font-weight: 500; margin: 12px 0 10px; color: #131313; }
      .tile-cta { font-size: 14px; font-weight: 500; color: #6b5cff; }

      .feature-card {
        background: #fff;
        border-radius: 20px;
        padding: 20px 22px;
        box-shadow: rgba(0,0,0,0.1) 0px 4px 8px 0px;
        margin-bottom: 12px;
      }
      .pill {
        display: inline-block;
        border-radius: 80px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 500;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }
      .pill-shipped { background: #eeebff; color: #6b5cff; }
      .pill-in_progress { background: #f4f4f5; color: #131313; }
      .pill-upcoming { background: #f4f4f5; color: #6b6b76; }

      [data-testid="stBaseButton-primary"], .stDownloadButton button, [data-testid="stBaseLinkButton-secondary"] {
        border-radius: 80px !important;
        font-weight: 500 !important;
        border: 1px solid #131313 !important;
        background: #131313 !important;
        color: #fff !important;
      }
      [data-testid="stBaseButton-primary"]:hover {
        border-color: #6b5cff !important;
        background: #6b5cff !important;
      }
      div[data-testid="stColumn"]:has(.metric-tile) .stButton {
        margin-top: -148px;
        height: 148px;
        position: relative;
        z-index: 2;
      }
      div[data-testid="stColumn"]:has(.metric-tile) .stButton button {
        background: transparent !important;
        color: transparent !important;
        border: 1px solid transparent !important;
        border-radius: 20px !important;
        box-shadow: none !important;
        min-height: 148px !important;
        width: 100%;
      }
      div[data-testid="stColumn"]:has(.metric-tile) .stButton button:hover {
        border-color: #6b5cff !important;
        background: transparent !important;
      }
      div[data-testid="stSidebar"] { background: #fff; }
      .stSelectbox, .stTextInput { }
      hr { border: none; border-top: 1px solid #e8e8e8; }
    </style>
    """,
    unsafe_allow_html=True,
)


def database_url() -> str | None:
    return os.environ.get("DATABASE_URL") or None


def is_placeholder_url(url: str | None) -> bool:
    if not url:
        return True
    return "user:password@localhost" in url or "user:pass@localhost" in url


@st.cache_resource(show_spinner=False)
def connect(url: str) -> psycopg.Connection:
    return psycopg.connect(url, autocommit=True, row_factory=dict_row, connect_timeout=3)


def query_df(sql: str, params: dict | None = None) -> pd.DataFrame:
    conn = connect(database_url() or "")
    with conn.cursor() as cursor:
        cursor.execute(sql, params or {})
        rows = cursor.fetchall()
    return pd.DataFrame(rows)


def empty_state(message: str) -> None:
    st.info(message)


def can_query(url: str) -> bool:
    try:
        conn = connect(url)
        with conn.cursor() as cursor:
            cursor.execute("select 1 from workspaces limit 1")
        return True
    except Exception:
        return False


def current_view() -> str:
    view = st.query_params.get("view", "Overview")
    return view if view in PAGES else "Overview"


def current_status() -> str:
    status = st.query_params.get("status", "All")
    return status if status in ["All", "Shipped", "In flight", "Upcoming"] else "All"


def go_to(view: str, status: str | None = None) -> None:
    """Navigate from a widget callback, before widgets are instantiated."""
    st.session_state.nav_page = view
    st.query_params["view"] = view
    if status and status != "All":
        st.session_state.feature_status = status
        st.query_params["status"] = status
        return
    st.session_state.feature_status = "All"
    if "status" in st.query_params:
        del st.query_params["status"]


def sync_query(view: str, status: str | None = None) -> None:
    """Update the URL only. Safe after nav widgets already exist."""
    st.query_params["view"] = view
    if status and status != "All":
        st.query_params["status"] = status
    elif "status" in st.query_params:
        del st.query_params["status"]


def tile_button(
    label: str,
    value: int,
    cta: str,
    key: str,
    view: str,
    status: str | None = None,
    active: bool = False,
) -> None:
    border = "#6b5cff" if active else "transparent"
    st.markdown(
        f"""
        <div class="metric-tile" style="border-color:{border}">
          <div class="tile-kicker">{html_lib.escape(label)}</div>
          <div class="tile-value">{value}</div>
          <div class="tile-cta">{html_lib.escape(cta)}</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    st.button(
        f"Open {label}",
        key=key,
        type="secondary",
        use_container_width=True,
        on_click=go_to,
        args=(view, status),
    )


def status_pill(status: str) -> str:
    label = STATUS_LABELS.get(status, status)
    return f'<span class="pill pill-{status}">{label}</span>'


url = database_url()
using_local = False
if is_placeholder_url(url) or (url and ".wheel-pg" in url and not can_query(url)):
    from local_db import ensure_local_database

    url = ensure_local_database()
    os.environ["DATABASE_URL"] = url
    using_local = True
    st.cache_resource.clear()
elif not url or not can_query(url):
    st.title("Wheel")
    st.error("Cannot reach DATABASE_URL. For local demo, leave it unset so Streamlit can start embedded Postgres.")
    st.stop()

try:
    workspaces = query_df(
        "select id, name, slug, created_at from workspaces order by created_at asc"
    )
except Exception as error:
    st.title("Wheel")
    st.error("Could not read Postgres after starting the local database.")
    st.exception(error)
    st.stop()

st.sidebar.markdown("### Workspace")
if using_local:
    st.sidebar.caption("Local Postgres in `.wheel-pg`")

if workspaces.empty:
    st.markdown(
        """
        <div class="brand-lockup">
          <svg class="brand-mark" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
            <polygon points="18,2 27.4,5.1 33.2,13.1 33.2,22.9 27.4,30.9 18,34 8.6,30.9 2.8,22.9 2.8,13.1 8.6,5.1" fill="#6b5cff"/>
          </svg>
          <div>
            <div class="brand-kicker">Feature intel</div>
            <p class="brand-title">Wheel</p>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    empty_state("No workspaces yet. Sign in to the Next.js app once to create one, then refresh.")
    st.stop()

workspace_labels = {
    str(row["id"]): f"{row['name']} ({row['slug']})" for row in workspaces.to_dict("records")
}
workspace_id = st.sidebar.selectbox(
    "Workspace",
    options=list(workspace_labels),
    index=next(
        (i for i, key in enumerate(workspace_labels) if workspace_labels[key].endswith("(northloop)")),
        0,
    ),
    format_func=lambda value: workspace_labels[value],
    label_visibility="collapsed",
)
if st.sidebar.button("Refresh data", type="primary"):
    st.cache_resource.clear()
    st.rerun()

audience_choice = st.sidebar.radio("Audience", ["Sales & GTM", "Internal", "All work"], index=0)

features = query_df(
    """
    select
      id, title, summary, status, audience, source, source_url, talking_points,
      shipped_at, last_seen_at, slack_notified_at, created_at, updated_at
    from features
    where workspace_id = %(workspace_id)s
    order by shipped_at desc nulls last, updated_at desc
    """,
    {"workspace_id": workspace_id},
)
briefings = query_df(
    """
    select id, title, body_markdown, payload, period_start, period_end,
           slack_channel_id, slack_message_ts, created_at
    from briefings
    where workspace_id = %(workspace_id)s
    order by created_at desc
    """,
    {"workspace_id": workspace_id},
)
connections = query_df(
    """
    select provider, metadata, updated_at
    from connections
    where workspace_id = %(workspace_id)s
    order by provider
    """,
    {"workspace_id": workspace_id},
)

if "nav_page" not in st.session_state:
    st.session_state.nav_page = current_view()
if "feature_status" not in st.session_state:
    st.session_state.feature_status = current_status()

if not features.empty and "audience" in features.columns:
    if audience_choice == "Sales & GTM":
        features = features[features["audience"] == "sales"]
    elif audience_choice == "Internal":
        features = features[features["audience"] == "internal"]

page = st.sidebar.radio("View", PAGES, key="nav_page")
if current_view() != page:
    sync_query(page, st.session_state.feature_status if page == "Features" else None)

status_filter = st.session_state.feature_status

status_counts = (
    features["status"].value_counts() if not features.empty else pd.Series(dtype=int)
)


def count_for(status: str) -> int:
    return int(status_counts.get(status, 0))


st.markdown(
    """
    <div class="brand-lockup">
      <svg class="brand-mark" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <polygon points="18,2 27.4,5.1 33.2,13.1 33.2,22.9 27.4,30.9 18,34 8.6,30.9 2.8,22.9 2.8,13.1 8.6,5.1" fill="#6b5cff"/>
      </svg>
      <div>
        <div class="brand-kicker">Feature intel</div>
        <p class="brand-title">Wheel</p>
      </div>
    </div>
    <p class="brand-sub">Northloop demo: sales-facing intel by default. Internal platform work is a separate segment.</p>
    """,
    unsafe_allow_html=True,
)

t1, t2, t3, t4 = st.columns(4)
with t1:
    tile_button(
        "Shipped",
        count_for("shipped"),
        "View features →",
        "tile_shipped",
        "Features",
        "Shipped",
        active=page == "Features" and status_filter == "Shipped",
    )
with t2:
    tile_button(
        "In flight",
        count_for("in_progress"),
        "View features →",
        "tile_flight",
        "Features",
        "In flight",
        active=page == "Features" and status_filter == "In flight",
    )
with t3:
    tile_button(
        "Upcoming",
        count_for("upcoming"),
        "View features →",
        "tile_upcoming",
        "Features",
        "Upcoming",
        active=page == "Features" and status_filter == "Upcoming",
    )
with t4:
    tile_button(
        "Briefings",
        len(briefings),
        "Open memos →",
        "tile_briefings",
        "Briefings",
        active=page == "Briefings",
    )

st.write("")


if page == "Overview":
    st.subheader("Recently shipped")
    recent = features[features["status"] == "shipped"].head(8) if not features.empty else features
    if recent.empty:
        empty_state("No shipped features yet. Connect GitHub in the web app and run a sync.")
    else:
        for row in recent.to_dict("records"):
            date = (
                pd.to_datetime(row["shipped_at"]).strftime("%b %d, %Y")
                if pd.notna(row["shipped_at"])
                else "No ship date"
            )
            slack = "Posted to Slack" if pd.notna(row["slack_notified_at"]) else "Not posted"
            summary = str(row["summary"])[:280] if pd.notna(row["summary"]) else ""
            link = (
                f'<a href="{html_lib.escape(str(row["source_url"]), quote=True)}" target="_blank" rel="noreferrer" style="color:#6b5cff;text-decoration:none;font-weight:500;">Open source</a>'
                if pd.notna(row["source_url"])
                else ""
            )
            st.markdown(
                f"""
                <div class="feature-card">
                  {status_pill(str(row["status"]))}
                  <div style="font-size:18px;font-weight:500;margin:10px 0 6px;">{html_lib.escape(str(row["title"]))}</div>
                  <div style="color:#6b6b76;font-size:15px;line-height:24px;">{html_lib.escape(summary)}</div>
                  <div style="margin-top:12px;color:#6b6b76;font-size:13px;">{date} · {html_lib.escape(str(row["source"]))} · {slack} {link}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

elif page == "Features":
    st.subheader("Features")
    st.caption("Normalized items from GitHub and Jira.")
    left, mid, right = st.columns([2, 1, 1])
    search = left.text_input("Search", placeholder="Search title or summary")
    status = mid.selectbox(
        "Status",
        ["All", "Shipped", "In flight", "Upcoming"],
        key="feature_status",
    )
    if status != current_status():
        sync_query("Features", status)
    source = right.selectbox(
        "Source",
        ["All"] + sorted(features["source"].dropna().unique().tolist()) if not features.empty else ["All"],
    )

    view = features.copy()
    if not view.empty:
        view["status_label"] = view["status"].map(STATUS_LABELS).fillna(view["status"])
        if search.strip():
            needle = search.strip().lower()
            view = view[
                view["title"].fillna("").str.lower().str.contains(needle)
                | view["summary"].fillna("").str.lower().str.contains(needle)
            ]
        status_key = {v: k for k, v in STATUS_LABELS.items()}.get(status)
        if status_key:
            view = view[view["status"] == status_key]
        if source != "All":
            view = view[view["source"] == source]

    if view.empty:
        empty_state("No features match these filters.")
    else:
        table = view[
            ["title", "status_label", "audience", "source", "shipped_at", "source_url", "summary"]
        ].rename(
            columns={
                "title": "Feature",
                "status_label": "Status",
                "audience": "Audience",
                "source": "Source",
                "shipped_at": "Shipped",
                "source_url": "URL",
                "summary": "Summary",
            }
        )
        st.dataframe(
            table,
            use_container_width=True,
            hide_index=True,
            column_config={
                "URL": st.column_config.LinkColumn("URL"),
                "Shipped": st.column_config.DatetimeColumn("Shipped", format="YYYY-MM-DD"),
            },
        )
        st.caption(f"{len(view)} of {len(features)} features")

elif page == "Demo notes":
    st.subheader("Demo notes")
    st.caption("Talking points for shipped work and near-term roadmap.")
    shipped = features[features["status"] == "shipped"] if not features.empty else features
    pipeline = (
        features[features["status"].isin(["in_progress", "upcoming"])] if not features.empty else features
    )

    st.markdown("##### Demo-ready")
    if shipped.empty:
        empty_state("Nothing shipped to demo yet.")
    else:
        for row in shipped.head(20).to_dict("records"):
            with st.expander(str(row["title"]), expanded=False):
                if pd.notna(row["talking_points"]) and str(row["talking_points"]).strip():
                    st.write(row["talking_points"])
                elif pd.notna(row["summary"]):
                    st.write(row["summary"])
                else:
                    st.write("No talking points stored yet.")
                if pd.notna(row["source_url"]):
                    st.link_button("Open source", str(row["source_url"]))

    st.markdown("##### Coming next")
    if pipeline.empty:
        empty_state("No in-flight or upcoming items.")
    else:
        show = pipeline.copy()
        show["status_label"] = show["status"].map(STATUS_LABELS)
        st.dataframe(
            show[["title", "status_label", "source", "source_url"]].rename(
                columns={
                    "title": "Feature",
                    "status_label": "Status",
                    "source": "Source",
                    "source_url": "URL",
                }
            ),
            use_container_width=True,
            hide_index=True,
            column_config={"URL": st.column_config.LinkColumn("URL")},
        )

elif page == "Briefings":
    st.subheader("Briefings")
    st.caption("Generated demo and roadmap memos.")
    if briefings.empty:
        empty_state("No briefings yet. Generate one from the web Settings page.")
    else:
        options = {
            str(row["id"]): f"{row['title']} · {pd.to_datetime(row['created_at']).strftime('%b %d, %Y')}"
            for row in briefings.to_dict("records")
        }
        selected = st.selectbox("Briefing", options=list(options), format_func=lambda value: options[value])
        row = briefings[briefings["id"].astype(str) == selected].iloc[0]
        posted = "Posted to Slack" if pd.notna(row["slack_message_ts"]) else "Not posted to Slack"
        st.caption(
            f"{pd.to_datetime(row['period_start']).strftime('%b %d')} – "
            f"{pd.to_datetime(row['period_end']).strftime('%b %d, %Y')} · {posted}"
        )
        payload = row["payload"]
        if isinstance(payload, str):
            try:
                payload = json.loads(payload)
            except json.JSONDecodeError:
                payload = {}
        if isinstance(payload, dict) and payload.get("intro"):
            st.write(payload["intro"])
            for heading, key in (
                ("Demo-ready (shipped)", "shipped"),
                ("In flight", "inProgress"),
                ("Coming soon", "upcoming"),
            ):
                items = payload.get(key) or []
                st.markdown(f"### {heading}")
                if not items:
                    st.caption("None this period.")
                for item in items:
                    title = item.get("title", "Untitled")
                    point = item.get("talkingPoint") or ""
                    item_url = item.get("url")
                    line = f"- **{title}** — {point}"
                    if item_url:
                        line += f" ([source]({item_url}))"
                    st.markdown(line)
        else:
            st.markdown(row["body_markdown"])

else:
    st.subheader("Connections")
    st.caption("Integrations stored for this workspace. Tokens stay in the web app.")
    if connections.empty:
        empty_state("No connections yet. Use the Next.js Settings page to install GitHub, Jira, and Slack.")
    else:
        for row in connections.to_dict("records"):
            metadata = row["metadata"] if isinstance(row["metadata"], dict) else {}
            if isinstance(row["metadata"], str):
                try:
                    metadata = json.loads(row["metadata"])
                except json.JSONDecodeError:
                    metadata = {}
            details = []
            if metadata.get("lastIngestAt"):
                details.append(f"Last ingest: {metadata['lastIngestAt']}")
            if metadata.get("channelId"):
                details.append(f"Slack channel: `{metadata.get('channelName') or metadata['channelId']}`")
            if metadata.get("siteName"):
                details.append(f"Jira site: {metadata['siteName']}")
            if metadata.get("installationId"):
                details.append(f"GitHub install: {metadata['installationId']}")
            meta_line = " · ".join(details) if details else f"Updated {row['updated_at']}"
            st.markdown(
                f"""
                <div class="feature-card">
                  <div class="tile-kicker">{row["provider"]}</div>
                  <div style="font-size:20px;font-weight:500;margin:8px 0 6px;">{str(row["provider"]).title()}</div>
                  <div style="color:#6b6b76;font-size:15px;">{meta_line}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )
