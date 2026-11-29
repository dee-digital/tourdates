"""Settings, all from environment variables so the scheduled job needs no files."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from zoneinfo import ZoneInfo


def _env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    return value if value not in (None, "") else default


@dataclass(frozen=True)
class Settings:
    database_url: str = _env("DATABASE_URL", "postgresql://tourdates:tourdates@localhost:5432/tourdates")
    anthropic_api_key: str | None = _env("ANTHROPIC_API_KEY")
    extract_model: str = _env("EXTRACT_MODEL", "claude-haiku-5-5")       # cheap, handles images
    verify_model: str = _env("VERIFY_MODEL", "claude-haiku-5-5")         # second opinion (independent call)
    user_agent: str = _env("CRAWLER_USER_AGENT",
                           "tourdatesbot/0.1 (+https://tourdates.info/about-our-crawler)")
    request_delay_s: float = float(_env("CRAWL_DELAY_SECONDS", "3"))
    timezone: ZoneInfo = ZoneInfo(_env("TIMEZONE", "Australia/Sydney"))
    # Instagram Graph API (Business Discovery) - needs our own IG business account
    ig_user_id: str | None = _env("IG_USER_ID")
    ig_access_token: str | None = _env("IG_ACCESS_TOKEN")
    graph_api_version: str = _env("GRAPH_API_VERSION", "v25.0")
    youtube_api_key: str | None = _env("YOUTUBE_API_KEY")
    spotify_client_id: str | None = _env("SPOTIFY_CLIENT_ID")
    spotify_client_secret: str | None = _env("SPOTIFY_CLIENT_SECRET")
    site_url: str = _env("SITE_URL", "https://tourdates.info")
    revalidate_secret: str | None = _env("REVALIDATE_SECRET")


SOURCE_TRUST = {
    "venue_page": 0.7,
    "ticketing": 0.65,
    "instagram_venue": 0.6,
    "instagram_artist": 0.55,
    "email": 0.65,
    "aggregator": 0.5,
}

settings = Settings()


def db_dir() -> Path:
    """Where schema.sql and seed/ live, whether installed as a package or run from the repo."""
    candidates = [os.environ.get("TOURDATES_DB_DIR"), Path(__file__).resolve().parents[2] / "db",
                  Path.cwd().parent / "db", Path.cwd() / "db", Path("/app/db")]
    for c in candidates:
        if c and (Path(c) / "schema.sql").exists():
            return Path(c)
    raise FileNotFoundError("db/schema.sql not found; set TOURDATES_DB_DIR")
