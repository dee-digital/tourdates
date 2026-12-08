"""Band members, from db/seed/artist_members.csv (artist,member,role,source,basis,key).

Only published line-ups go in: the band's own site, its agent or label, a reference page,
or a gig listing that names who is playing. `basis` is `web` for those (with `source`),
or `name` when the act's own name says who is in it ("Stella & Sophia Julius"),
or `band` for a line-up the band or its manager sent in through the artist page form
(table lineup_submissions), once checked.

One musician row per person. The same name in two bands is treated as the same person,
which is right almost every time on a local scene. When it isn't, give one of them a
different `key` (their page slug), e.g. `john-smith-drums`, and the two stay apart.

`tourdates members` loads the file into the local database. `tourdates members --sql`
prints the same change as SQL for Neon, matching artists by slug.
"""
from __future__ import annotations

import csv
from pathlib import Path

from .config import db_dir
from .normalise import name_key, slugify

BASES = ("web", "name", "band")


def load(path: Path | None = None) -> list[dict]:
    path = path or db_dir() / "seed" / "artist_members.csv"
    if not path.exists():
        return []
    rows, order = [], {}
    with path.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            artist, member = (r.get("artist") or "").strip(), (r.get("member") or "").strip()
            basis = (r.get("basis") or "").strip().lower()
            if not artist or not member or basis not in BASES:
                continue
            if basis == "web" and not (r.get("source") or "").strip():
                continue  # a line-up we can't point to doesn't go on the site
            pos = order[artist] = order.get(artist, -1) + 1
            rows.append({
                "artist": artist, "member": member, "role": (r.get("role") or "").strip() or None,
                "source": (r.get("source") or "").strip() or None, "basis": basis, "position": pos,
                "slug": (r.get("key") or "").strip() or slugify(member),
            })
    return rows


def _q(v) -> str:
    return "NULL" if v is None else "'" + str(v).replace("'", "''") + "'"


def statements(rows: list[dict], artist_slugs: dict[str, str]) -> list[str]:
    """Idempotent SQL. `artist_slugs` maps name_key(artist name) -> slug; unknown acts are skipped."""
    out, people = [], {}
    for r in rows:
        people.setdefault(r["slug"], r["member"])
    for slug, name in people.items():
        own = artist_slugs.get(name_key(name))  # they also play under their own name
        link = f"(SELECT id FROM artists WHERE slug = {_q(own)})" if own else "NULL"
        out.append(
            f"INSERT INTO musicians (slug, name, artist_id) VALUES ({_q(slug)}, {_q(name)}, {link}) "
            f"ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, artist_id = EXCLUDED.artist_id, updated_at = now() "
            f"WHERE musicians.name IS DISTINCT FROM EXCLUDED.name OR musicians.artist_id IS DISTINCT FROM EXCLUDED.artist_id")
    bands: dict[str, list[str]] = {}
    for r in rows:
        a = artist_slugs.get(name_key(r["artist"]))
        if not a:
            continue
        bands.setdefault(a, []).append(r["slug"])
        out.append(
            "INSERT INTO artist_members (artist_id, musician_id, role, position, source, basis) "
            f"SELECT a.id, m.id, {_q(r['role'])}, {r['position']}, {_q(r['source'])}, {_q(r['basis'])} "
            f"FROM artists a, musicians m WHERE a.slug = {_q(a)} AND m.slug = {_q(r['slug'])} "
            "ON CONFLICT (artist_id, musician_id) DO UPDATE SET role = EXCLUDED.role, position = EXCLUDED.position, "
            "source = EXCLUDED.source, basis = EXCLUDED.basis")
    # Someone dropped from a researched line-up has left the band: unlink them.
    for a, slugs in bands.items():
        keep = ", ".join(_q(s) for s in slugs)
        out.append(
            "DELETE FROM artist_members WHERE artist_id = (SELECT id FROM artists WHERE slug = "
            f"{_q(a)}) AND musician_id NOT IN (SELECT id FROM musicians WHERE slug IN ({keep}))")
    return out


def artist_slugs(conn) -> dict[str, str]:
    return {name_key(r["name"]): r["slug"] for r in conn.execute("SELECT name, slug FROM artists").fetchall()}


def assign(conn) -> dict:
    rows = load()
    slugs = artist_slugs(conn)
    for s in statements(rows, slugs):
        conn.execute(s)
    missing = sorted({r["artist"] for r in rows if name_key(r["artist"]) not in slugs})
    n = conn.execute("SELECT count(*) AS n FROM artist_members").fetchone()["n"]
    return {"links": n, "musicians": conn.execute("SELECT count(*) AS n FROM musicians").fetchone()["n"],
            "unknown_acts": missing}
