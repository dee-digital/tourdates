"""Long-form artist profiles, from db/seed/artist_profiles.json.

A profile is the "About" section of an artist page: a few paragraphs in the site's own
voice, plus facts at a glance (where they're from, label, records, best-known songs).
The voice can be ours but the facts can't: every profile lists the pages it was
researched from in `sources`, and those are shown under it. Nothing here is generated
by the crawl; profiles are written by hand (or by Claude, on request) and checked.

`tourdates profiles` loads the file into the local database. `tourdates profiles --sql`
prints the same change as SQL for Neon, matching artists by slug.
"""
from __future__ import annotations

import json
from pathlib import Path

from .config import db_dir
from .normalise import name_key

FIELDS = ("about", "facts", "records", "known_for", "sources", "checked")


def load(path: Path | None = None) -> dict[str, dict]:
    """Artist name -> profile. Profiles without both a story and a source are skipped."""
    path = path or db_dir() / "seed" / "artist_profiles.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    out = {}
    for artist, p in data.items():
        if artist.startswith("_") or not isinstance(p, dict):
            continue
        about = [s.strip() for s in p.get("about") or [] if str(s).strip()]
        sources = [s.strip() for s in p.get("sources") or [] if str(s).strip()]
        if not about or not sources:
            continue  # a profile we can't point to doesn't go on the site
        clean = {k: p[k] for k in FIELDS if p.get(k)}
        clean["about"], clean["sources"] = about, sources
        out[artist] = clean
    return out


def _q(v) -> str:
    return "NULL" if v is None else "'" + str(v).replace("'", "''") + "'"


def statements(profiles: dict[str, dict], artist_slugs: dict[str, str]) -> list[str]:
    """Idempotent SQL. `artist_slugs` maps name_key(artist name) -> slug; unknown acts are skipped."""
    out = []
    for artist, p in profiles.items():
        slug = artist_slugs.get(name_key(artist))
        if not slug:
            continue
        body = json.dumps(p, ensure_ascii=False)
        out.append(f"UPDATE artists SET profile = {_q(body)}::jsonb, updated_at = now() "
                   f"WHERE slug = {_q(slug)} AND profile IS DISTINCT FROM {_q(body)}::jsonb")
    return out


def artist_slugs(conn) -> dict[str, str]:
    return {name_key(r["name"]): r["slug"] for r in conn.execute("SELECT name, slug FROM artists").fetchall()}


def assign(conn) -> dict:
    profiles = load()
    slugs = artist_slugs(conn)
    for s in statements(profiles, slugs):
        conn.execute(s)
    n = conn.execute("SELECT count(*) AS n FROM artists WHERE profile IS NOT NULL").fetchone()["n"]
    return {"profiles": n, "unknown_acts": sorted(a for a in profiles if name_key(a) not in slugs)}
