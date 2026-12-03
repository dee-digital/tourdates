"""Load the research for every region into the database.

db/seed/regions.json      one entry per region: name, city, status (live/building), zones for the filters
db/seed/regions/<slug>/   venues.csv and gigs.csv for that region
db/seed/artist_genres.csv genres, shared by all regions (artists tour)


Each seed gig was read off its source page during research, so it is stored
as a sighting of that source with verified=True. From then on the daily crawl
keeps it current like any other gig.
"""
from __future__ import annotations

import csv
import json
from collections import OrderedDict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse

from . import genres, store
from .config import db_dir
from .models import RawGig
from .normalise import slugify
from .validate import clean, mark_stale_page

TICKETING_HOSTS = ("trybooking.com", "humanitix.com", "moshtix.com", "ticketek.com", "oztix.com",
                   "eventbrite.com", "ticketmaster.com", "untappd.com", "megatix.com")
AGGREGATOR_HOSTS = ("songkick.com", "bandsintown.com", "pittwateronlinenews.com", "northernbeaches.nsw.gov.au",
                    "jambase.com", "allevents.in", "whatson.cityofsydney.nsw.gov.au")


def source_kind(url: str) -> str:
    host = urlparse(url).netloc.lower()
    if "instagram.com" in host:
        return "instagram"
    if any(h in host for h in TICKETING_HOSTS):
        return "ticketing"
    if any(h in host for h in AGGREGATOR_HOSTS):
        return "aggregator"  # listings sites: lower trust, and never the venue's own website
    return "venue_page"


TRUST = {"venue_page": 0.7, "ticketing": 0.65, "aggregator": 0.5, "instagram": 0.6, "email": 0.65}


def get_source(conn, url: str, venue_id: int, fetch_method: str = "http") -> dict:
    kind = source_kind(url)
    url_or_handle = url if kind != "instagram" else url.rstrip("/").split("/")[-1].lower()
    row = conn.execute("""INSERT INTO sources (venue_id, kind, url, fetch_method, trust)
                          VALUES (%s,%s,%s,%s,%s)
                          ON CONFLICT (kind, url) DO UPDATE SET venue_id = COALESCE(sources.venue_id, EXCLUDED.venue_id)
                          RETURNING *""",
                       (venue_id, kind, url_or_handle, "instagram" if kind == "instagram" else fetch_method,
                        TRUST[kind])).fetchone()
    return row


def load_regions(conn, path: Path) -> list[dict]:
    """Upsert every region's settings. Returns them in order, each with its database id."""
    regions = json.loads(path.read_text(encoding="utf-8"))
    for r in regions:
        r["id"] = conn.execute("""
            INSERT INTO regions (slug, name, city, city_slug, state, timezone, status, sort, tagline, phrase, nickname, intro, place, zones)
            VALUES (%(slug)s, %(name)s, %(city)s, %(city_slug)s, %(state)s, %(timezone)s, %(status)s, %(sort)s,
                    %(tagline)s, %(phrase)s, %(nickname)s, %(intro)s, %(place)s, %(zones)s::jsonb)
            ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, city_slug = EXCLUDED.city_slug,
              state = EXCLUDED.state, timezone = EXCLUDED.timezone, status = EXCLUDED.status, sort = EXCLUDED.sort,
              tagline = EXCLUDED.tagline, phrase = EXCLUDED.phrase, nickname = EXCLUDED.nickname, intro = EXCLUDED.intro, place = EXCLUDED.place, zones = EXCLUDED.zones
            RETURNING id""",
            {**{k: r.get(k) for k in ("slug", "name", "city", "city_slug", "state", "tagline", "phrase", "nickname", "intro", "place")},
             "timezone": r.get("timezone", "Australia/Sydney"), "status": r.get("status", "building"),
             "sort": r.get("sort", 100), "zones": json.dumps(r.get("zones", []))}).fetchone()["id"]
    return regions


def load_venues(conn, path: Path, region_id: int) -> dict[str, dict]:
    venues: dict[str, dict] = {}
    with path.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            gig_page = (r.get("gig_page") or "").strip()
            website = None
            if gig_page and source_kind(gig_page) == "venue_page":
                p = urlparse(gig_page)
                website = f"{p.scheme}://{p.netloc}/"
            instagram = (r.get("instagram") or "").strip().lstrip("@").lower() or None
            num = lambda k: float(r[k]) if (r.get(k) or "").strip() else None
            v = conn.execute("""INSERT INTO venues (slug, name, suburb, region_id, address, postcode, lat, lng,
                                                    website, instagram, notes)
                                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                                ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, suburb=EXCLUDED.suburb,
                                  region_id=EXCLUDED.region_id,
                                  address=COALESCE(EXCLUDED.address, venues.address),
                                  postcode=COALESCE(EXCLUDED.postcode, venues.postcode),
                                  lat=COALESCE(EXCLUDED.lat, venues.lat),
                                  lng=COALESCE(EXCLUDED.lng, venues.lng),
                                  website=COALESCE(EXCLUDED.website, venues.website),
                                  instagram=COALESCE(EXCLUDED.instagram, venues.instagram),
                                  notes=EXCLUDED.notes, updated_at=now()
                                RETURNING *""",
                             (slugify(r["name"]), r["name"].strip(), r["suburb"].strip(), region_id,
                              (r.get("address") or "").strip() or None, (r.get("postcode") or "").strip() or None,
                              num("lat"), num("lng"), website, instagram, r.get("notes") or None)).fetchone()
            venues[r["name"].strip()] = v
            method = (r.get("fetch_method") or "http").strip()
            if gig_page and method in ("http", "browser"):
                get_source(conn, gig_page, v["id"], method)
            if instagram:
                get_source(conn, f"https://www.instagram.com/{instagram}/", v["id"])
            if method == "email":
                conn.execute("""INSERT INTO sources (venue_id, kind, url, fetch_method, trust)
                                VALUES (%s,'email',%s,'email',0.65) ON CONFLICT DO NOTHING""",
                             (v["id"], f"email:{v['slug']}"))
    return venues


def group_rows(rows: list[dict]) -> "OrderedDict[tuple, list[dict]]":
    """The research sheet has one row per act; a show is acts sharing a date, venue and event name."""
    groups: OrderedDict[tuple, list[dict]] = OrderedDict()
    for r in rows:
        key = (r["date"], r["venue"], r["event"] or r["artist"])
        groups.setdefault(key, []).append(r)
    return groups


def load_gigs(conn, path: Path, venues: dict[str, dict], today: date) -> int:
    with path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    cache = store.known_artists(conn)
    count = 0
    for (d, venue_name, title), acts in group_rows(rows).items():
        venue = venues[venue_name]
        first = acts[0]
        raw = RawGig(
            date_text=d,
            time_text=first["time"],
            title=title,
            artists=[a["artist"] for a in acts],
            entry_text=first["entry"],
            description=first["about"] if len(acts) == 1 and first["about"] else None,
            instagram_handles={a["artist"]: a["instagram"] for a in acts if a["instagram"]},
            source_url=first["source"],
            # The show's own ticket or booking page, if the crawl followed one ("tickets" column).
            ticket_url=next((a.get("tickets") for a in acts if a.get("tickets")), None),
        )
        # Each row was read off a live listing, so judge it as of the day before the gig: a past row is a
        # record of what the venue programmed (history for venue pages), not a stale page.
        as_of = today
        if d:
            try:
                as_of = min(today, date.fromisoformat(d) - timedelta(days=1))
            except ValueError:
                pass
        gig = clean(raw, as_of)
        if not d:
            gig.flags.append("weekday_mismatch")  # e.g. 7th Day's "Sun 30 Jan" (a Saturday)
        mark_stale_page([gig], as_of)
        source = get_source(conn, first["source"], venue["id"],
                            "browser" if "buckettys" in first["source"] else "http")
        event_id = store.upsert_gig(conn, venue=venue, source=source, gig=gig,
                                    verified=bool(d), raw=raw.__dict__, cache=cache)
        for a in acts:  # bios from the venue listing
            if a["about"]:
                conn.execute("""UPDATE artists SET bio = COALESCE(bio, %s)
                                WHERE id IN (SELECT artist_id FROM event_artists WHERE event_id=%s)
                                  AND name = %s""", (a["about"], event_id, a["artist"]))
        count += 1
    return count


def seed(conn, today: date, region: str | None = None) -> dict:
    seed_dir = db_dir() / "seed"
    summary: dict = {"regions": {}}
    for r in load_regions(conn, seed_dir / "regions.json"):
        folder = seed_dir / "regions" / r["slug"]
        if (region and r["slug"] != region) or not (folder / "venues.csv").exists():
            continue
        venues = load_venues(conn, folder / "venues.csv", r["id"])
        n = load_gigs(conn, folder / "gigs.csv", venues, today) if (folder / "gigs.csv").exists() else 0
        summary["regions"][r["slug"]] = {"status": r.get("status"), "venues": len(venues), "events": n}
    summary["genres"] = genres.assign(conn)
    summary["artists"] = conn.execute("SELECT count(*) AS n FROM artists").fetchone()["n"]
    return summary
