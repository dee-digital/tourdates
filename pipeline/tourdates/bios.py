"""Artist descriptions, every one traceable to where it came from.

A bio is one or two plain sentences about the act. We never write one from
imagination: each line is taken from something the act published about itself,
from the venue's own listing, or built from facts already in our database.

Three bases, strongest first:
1. `web`    - a published page about the act: their own site or socials where there is one,
              otherwise a reference or label page. `source` is that URL, shown on the page.
2. `venue`  - the blurb the venue printed beside the gig. `source` is the gig page.
3. `site`   - built from what we already hold (genre, venues played). No source URL,
              because the claim is ours and the gig list on the page is the evidence.

db/seed/artist_bios.csv (artist,bio,source,basis) is the researched list and always
wins. Venue blurbs that are really gig notes - "Headliner", "Original set", "DJ" -
are not descriptions of anyone, so they are dropped rather than shown.
"""
from __future__ import annotations

import csv
import re
from pathlib import Path

from .config import db_dir

BASES = ("web", "venue", "site")

# Venue scheduling notes that say nothing about who the act is.
SCRAP = re.compile(r"""^\s*(
    headliner | support(\s+act)? | original\s+set | covers?\s+set | acoustic\s+(solo\s+)?session
  | dj | dj\s+set | live\s+music | tbc | tba | free\s+entry | doors?\s+\d
  | (solo\s+)?acoustic\s+(solo\s+)?(session|set) | solo\s+session
  | part\s+of\s+an?\s+.{0,30}tour | \d{1,2}\+? | 18\+
)\s*[.!]?\s*$""", re.I | re.X)

MIN_LEN = 18   # shorter than this is a label, not a description

# Notes we wrote to ourselves about the listing, not about the act.
NOTE = re.compile(r"\b(listed as|weekday|but \d{1,2} \w+ \d{4} is a|date is|we think|unclear)\b", re.I)


def is_scrap(text: str | None) -> bool:
    """True when a stored bio is a gig note rather than a description of the act."""
    if not text or not text.strip():
        return True
    t = text.strip()
    return bool(SCRAP.match(t)) or bool(NOTE.search(t)) or len(t) < MIN_LEN


def load_researched(path: Path | None = None) -> dict[str, dict[str, str]]:
    path = path or db_dir() / "seed" / "artist_bios.csv"
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as f:
        out = {}
        for row in csv.DictReader(f):
            bio = (row.get("bio") or "").strip()
            basis = (row.get("basis") or "").strip().lower()
            if not bio or basis not in BASES:
                continue
            out[row["artist"].strip().lower()] = {
                "bio": bio, "source": (row.get("source") or "").strip() or None, "basis": basis,
            }
    return out


# Short, readable words for a derived line. The GENRES labels ("Folk & acoustic")
# read badly mid-sentence, so keep a plain noun phrase per key here.
PLAIN = {
    "rock": "rock act", "indie": "indie act", "covers": "covers act", "folk": "acoustic act",
    "blues": "blues act", "soul": "soul and funk act", "jazz": "jazz act", "country": "country act",
    "electronic": "DJ", "hiphop": "hip hop act", "reggae": "reggae act", "choir": "choir",
    "shows": "live show",
}


def from_site(genre_key: str | None, venues: list[str], gigs: int) -> str | None:
    """A last-resort line built only from facts we hold. None when we hold too few.

    Deliberately specific - gig count and venue names - so the pages don't all
    read the same, and so every word of it can be checked against the gig list
    printed underneath it.
    """
    what = PLAIN.get(genre_key or "")
    if not what or not venues:
        return None
    if len(venues) == 1:
        where = venues[0]
    elif len(venues) == 2:
        where = f"{venues[0]} and {venues[1]}"
    else:
        where = f"{venues[0]}, {venues[1]} and {len(venues) - 2} more"
    times = {1: "once", 2: "twice"}.get(gigs, f"{gigs} times")
    article = "An" if what[0] in "aeiou" else "A"
    return f"{article} {what} playing the Northern Beaches. We've listed them {times}, at {where}."


def assign(conn, researched: dict[str, dict[str, str]] | None = None) -> dict:
    """Give every artist the best description we can stand behind. Returns counts by basis."""
    researched = load_researched() if researched is None else researched
    rows = conn.execute("""
        SELECT a.id, a.name, a.bio, a.bio_basis, a.genre_keys,
               array_remove(array_agg(DISTINCT v.name), NULL) AS venues,
               count(DISTINCT e.id) AS gigs
        FROM artists a
        LEFT JOIN event_artists ea ON ea.artist_id = a.id
        LEFT JOIN events e ON e.id = ea.event_id
        LEFT JOIN venues v ON v.id = e.venue_id
        GROUP BY a.id ORDER BY a.id""").fetchall()

    counts = {"web": 0, "venue": 0, "site": 0, "none": 0, "dropped": 0}
    for r in rows:
        hit = researched.get(r["name"].strip().lower())
        if hit:
            bio, source, basis = hit["bio"], hit["source"], hit["basis"]
        elif not is_scrap(r["bio"]) and r["bio_basis"] in (None, "venue"):
            bio, source, basis = r["bio"].strip(), None, "venue"
        else:
            if r["bio"] and is_scrap(r["bio"]):
                counts["dropped"] += 1
            key = (r["genre_keys"] or [None])[0]
            bio = from_site(key, sorted(r["venues"] or []), r["gigs"])
            source, basis = None, "site" if bio else None

        if not bio:
            counts["none"] += 1
            conn.execute("UPDATE artists SET bio=NULL, bio_source=NULL, bio_basis=NULL WHERE id=%s",
                         (r["id"],))
            continue
        counts[basis] += 1
        conn.execute("UPDATE artists SET bio=%s, bio_source=%s, bio_basis=%s WHERE id=%s",
                     (bio, source, basis, r["id"]))
    return counts
