"""A short, fixed list of genres for the site's filter, and how each artist gets one.

Spotify and venue blurbs use hundreds of loose labels ("aussie indie", "bossa nova",
"party band"). The filter needs a dozen that a punter recognises, so every artist is
given one or two keys from GENRES:

1. db/seed/artist_genres.csv, the researched list, always wins;
2. otherwise keywords in the artist's bio, Spotify genres and gig title;
3. otherwise the genre most common among the other acts on the same bill;
4. otherwise the venue's usual genre (most common across its other gigs).

Every artist ends up with at least one key, so no gig falls out of a filter.
"""
from __future__ import annotations

import csv
import re
from collections import Counter
from pathlib import Path

from .config import db_dir

# Order is the order of the filter chips.
GENRES: dict[str, str] = {
    "rock": "Rock & punk",
    "indie": "Indie & alternative",
    "covers": "Covers & party bands",
    "folk": "Folk & acoustic",
    "blues": "Blues & roots",
    "soul": "Soul, funk & R&B",
    "jazz": "Jazz & swing",
    "country": "Country",
    "electronic": "DJs & electronic",
    "hiphop": "Hip hop",
    "reggae": "Reggae, ska & dub",
    "choir": "Choirs",
    "shows": "Stage shows",
}

# First match wins within a keyword group; an artist can match two groups.
KEYWORDS: list[tuple[str, str]] = [
    ("covers", r"\bcovers?\b|tribute|party band|cover band|singalong|sing-along|anthems|classic hits"),
    ("electronic", r"\bdj\b|\bdjs\b|house music|\bhouse\b|techno|trance|electronic|electronica|edm|"
                   r"drum (?:and|&|n) bass|\bdnb\b|disco house|eurodance|breakbeat|\brave\b"),
    ("hiphop", r"hip.?hop|\brap\b|rapper|\bmc\b|boom bap"),
    ("jazz", r"jazz|swing|big band|bossa|bebop|crooner"),
    ("soul", r"\bsoul\b|funk|r&b|\brnb\b|motown|neo.?soul|gospel"),
    ("blues", r"blues|roots|one-man band|rockabilly|rock 'n' roll|rock and roll"),
    ("country", r"country|bluegrass|americana|western swing"),
    ("folk", r"folk|acoustic|singer.?songwriter|ukulele|bush band|celtic|irish"),
    ("reggae", r"reggae|\bska\b|\bdub\b|dancehall"),
    ("rock", r"\brock\b|punk|metal|grunge|garage|hardcore|metalcore|prog"),
    ("indie", r"indie|alternative|alt-|shoegaze|dream pop|psych"),
    ("choir", r"\bchoir\b|chorus|a cappella"),
    ("shows", r"revue|cabaret|burlesque|comedy|magic show"),
]


def keys_from_text(*texts: str | None) -> list[str]:
    text = " ".join(t for t in texts if t).lower()
    if not text.strip():
        return []
    found = [key for key, pattern in KEYWORDS if re.search(pattern, text)]
    # "rock" inside "indie rock" or "blues rock" should not add a second chip.
    if "rock" in found and len(found) > 1 and not re.search(r"punk|metal|grunge|garage|hardcore", text):
        found.remove("rock")
    return found[:2]


def clean_keys(value: str | list[str]) -> list[str]:
    items = value.split("|") if isinstance(value, str) else value
    return [k.strip() for k in items if k.strip() in GENRES][:2]


def load_researched(path: Path | None = None) -> dict[str, list[str]]:
    path = path or db_dir() / "seed" / "artist_genres.csv"
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as f:
        return {row["artist"].strip().lower(): clean_keys(row["genres"]) for row in csv.DictReader(f)}


def assign(conn, researched: dict[str, list[str]] | None = None) -> dict:
    """Give every artist genre keys. Returns counts by how they were decided."""
    researched = load_researched() if researched is None else researched
    rows = conn.execute("""
        SELECT a.id, a.slug, a.name, a.bio, a.genres, a.genre_keys,
               string_agg(DISTINCT e.title || ' ' || coalesce(e.description, ''), ' ') AS gig_text
        FROM artists a
        LEFT JOIN event_artists ea ON ea.artist_id = a.id
        LEFT JOIN events e ON e.id = ea.event_id
        GROUP BY a.id ORDER BY a.id""").fetchall()

    decided: dict[int, list[str]] = {}
    how = Counter()
    for r in rows:
        keys = researched.get(r["name"].strip().lower())
        if keys:
            how["researched"] += 1
        else:
            # Only the artist's own words: a gig title like "NYE House Party" says
            # nothing about the support act's style.
            keys = keys_from_text(r["bio"], " ".join(r["genres"] or []))
            if not keys and r["genre_keys"]:
                keys = list(r["genre_keys"])  # keep an earlier decision
            how["keywords" if keys else "pending"] += 1
        decided[r["id"]] = keys

    # Fall back to the rest of the bill, then the venue's usual genre.
    pending = [r for r in rows if not decided[r["id"]]]
    for r in pending:
        mates = conn.execute("""
            SELECT DISTINCT ea2.artist_id FROM event_artists ea
            JOIN event_artists ea2 ON ea2.event_id = ea.event_id AND ea2.artist_id <> ea.artist_id
            WHERE ea.artist_id = %s""", (r["id"],)).fetchall()
        votes = Counter(k for m in mates for k in decided.get(m["artist_id"], []))
        source = "bill"
        if not votes:
            venue_mates = conn.execute("""
                SELECT DISTINCT ea2.artist_id FROM event_artists ea
                JOIN events e ON e.id = ea.event_id
                JOIN events e2 ON e2.venue_id = e.venue_id
                JOIN event_artists ea2 ON ea2.event_id = e2.id AND ea2.artist_id <> ea.artist_id
                WHERE ea.artist_id = %s""", (r["id"],)).fetchall()
            votes = Counter(k for m in venue_mates for k in decided.get(m["artist_id"], []))
            source = "venue"
        if not votes:
            votes = Counter(keys_from_text(r["gig_text"]))
            source = "gig title"
        if votes:
            decided[r["id"]] = [votes.most_common(1)[0][0]]
            how[source] += 1
            how["pending"] -= 1

    changed = 0
    for r in rows:
        keys = decided[r["id"]]
        if keys and list(r["genre_keys"] or []) != keys:
            conn.execute("UPDATE artists SET genre_keys = %s, updated_at = now() WHERE id = %s",
                         (keys, r["id"]))
            conn.execute("""INSERT INTO revalidate_queue (path) VALUES (%s)
                            ON CONFLICT (path) DO UPDATE SET queued_at = now()""",
                         (f"/artists/{r['slug']}",))
            changed += 1
    how["changed"] = changed
    return dict(how)
