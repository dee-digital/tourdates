"""Write gigs into the database: artist matching, sightings, confidence,
change detection (removed / cancelled gigs) and the site revalidation queue."""
from __future__ import annotations

from datetime import date, datetime, timezone

from .models import CleanGig
from .normalise import name_key, normalise_handle, slugify
from .resolve import KnownArtist, match_artist
from .validate import decide, is_generic_act

MISSING_RUNS_BEFORE_REMOVAL = 2


def _unique_slug(conn, table: str, base: str) -> str:
    slug, n = base, 2
    while conn.execute(f"SELECT 1 FROM {table} WHERE slug = %s", (slug,)).fetchone():
        slug = f"{base}-{n}"
        n += 1
    return slug


def known_artists(conn) -> list[KnownArtist]:
    rows = conn.execute("""
        SELECT a.id, a.name, a.name_key, a.instagram,
               COALESCE(array_agg(al.alias_key) FILTER (WHERE al.alias_key IS NOT NULL), '{}') AS aliases
        FROM artists a LEFT JOIN artist_aliases al ON al.artist_id = a.id
        GROUP BY a.id""").fetchall()
    return [KnownArtist(r["id"], r["name"], r["name_key"], r["instagram"], tuple(r["aliases"])) for r in rows]


def get_or_create_artist(conn, name: str, handle: str | None = None, website: str | None = None,
                         bio: str | None = None, cache: list[KnownArtist] | None = None) -> int:
    known = cache if cache is not None else known_artists(conn)
    handle = normalise_handle(handle)
    hit = match_artist(name, handle, known)
    key = name_key(name)
    if hit:
        if key != hit.name_key:
            conn.execute("INSERT INTO artist_aliases (artist_id, alias_key) VALUES (%s, %s) "
                         "ON CONFLICT DO NOTHING", (hit.id, key))
        conn.execute("""UPDATE artists SET
                          instagram = COALESCE(instagram, %s),
                          website = COALESCE(website, %s),
                          bio = COALESCE(bio, %s),
                          updated_at = now()
                        WHERE id = %s""", (handle, website, bio, hit.id))
        return hit.id
    slug = _unique_slug(conn, "artists", slugify(name))
    row = conn.execute("""INSERT INTO artists (slug, name, name_key, instagram, website, bio)
                          VALUES (%s, %s, %s, %s, %s, %s) RETURNING id""",
                       (slug, name.strip(), key, handle, website, bio)).fetchone()
    if cache is not None:
        cache.append(KnownArtist(row["id"], name, key, handle))
    queue(conn, f"/artists/{slug}")
    return row["id"]


def fingerprint(venue_id: int, gig: CleanGig) -> str:
    d = gig.event_date.isoformat() if gig.event_date else "nodate"
    lead = name_key(gig.artists[0]) if gig.artists else name_key(gig.title)
    t = gig.start.strftime("%H%M") if gig.start else ""
    return f"{venue_id}:{d}:{lead}:{t}"


def queue(conn, path: str) -> None:
    conn.execute("INSERT INTO revalidate_queue (path) VALUES (%s) ON CONFLICT (path) DO UPDATE "
                 "SET queued_at = now()", (path,))


def upsert_gig(conn, *, venue: dict, source: dict, gig: CleanGig, verified: bool | None,
               raw: dict, cache: list[KnownArtist] | None = None) -> int:
    fp = fingerprint(venue["id"], gig)
    existing = conn.execute("SELECT id, slug FROM events WHERE fingerprint = %s", (fp,)).fetchone()
    if existing:
        event_id, slug = existing["id"], existing["slug"]
        conn.execute("""UPDATE events SET title=%s, start_time=COALESCE(%s,start_time),
                          end_time=COALESCE(%s,end_time), doors_time=COALESCE(%s,doors_time),
                          entry_text=COALESCE(%s,entry_text), price_min=COALESCE(%s,price_min),
                          is_free=COALESCE(%s,is_free), ticket_url=COALESCE(%s,ticket_url),
                          description=COALESCE(%s,description), status='scheduled',
                          missing_streak=0, last_seen_at=now(), last_checked_at=now(), updated_at=now()
                        WHERE id=%s""",
                     (gig.title, gig.start, gig.end, gig.doors, gig.entry_text, gig.price_min,
                      gig.is_free, gig.ticket_url, gig.description, event_id))
    else:
        lead = gig.artists[0] if gig.artists else gig.title
        stamp = gig.event_date.isoformat() if gig.event_date else "date-tbc"
        venue_short = venue["name"].split("(")[0]  # "Bombies (Harbord Hotel rooftop)" -> "Bombies"
        slug = _unique_slug(conn, "events", slugify(f"{lead}-{venue_short}-{stamp}"))
        event_id = conn.execute("""INSERT INTO events (slug, venue_id, fingerprint, title, event_date,
                                     start_time, end_time, doors_time, entry_text, price_min, is_free,
                                     ticket_url, description)
                                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
                                (slug, venue["id"], fp, gig.title, gig.event_date, gig.start, gig.end,
                                 gig.doors, gig.entry_text, gig.price_min, gig.is_free, gig.ticket_url,
                                 gig.description)).fetchone()["id"]

    for order, name in enumerate(a for a in gig.artists if not is_generic_act(a)):
        artist_id = get_or_create_artist(conn, name, gig.instagram_handles.get(name),
                                         gig.artist_links.get(name), cache=cache)
        conn.execute("""INSERT INTO event_artists (event_id, artist_id, billing_order)
                        VALUES (%s,%s,%s) ON CONFLICT (event_id, artist_id)
                        DO UPDATE SET billing_order = EXCLUDED.billing_order""",
                     (event_id, artist_id, order))

    from psycopg.types.json import Jsonb
    conn.execute("INSERT INTO sightings (event_id, source_id, url, raw, verified) VALUES (%s,%s,%s,%s,%s)",
                 (event_id, source["id"], gig.source_url, Jsonb(raw), verified))

    others = conn.execute("""SELECT count(DISTINCT source_id) AS n FROM sightings
                             WHERE event_id = %s AND source_id <> %s""",
                          (event_id, source["id"])).fetchone()["n"]
    decision = decide(gig, source_trust=source["trust"], corroborating_sources=others, verified=verified)
    conn.execute("""UPDATE events SET confidence=%s, confidence_reasons=%s, publish_state=%s
                    WHERE id=%s""", (decision.confidence, decision.reasons, decision.publish_state, event_id))
    conn.execute("UPDATE venues SET last_gig_seen_at = now() WHERE id = %s", (venue["id"],))
    queue(conn, f"/gigs/{slug}")
    queue(conn, f"/venues/{venue['slug']}")
    return event_id


def mark_missing(conn, *, source: dict, seen_event_ids: set[int], today: date) -> list[int]:
    """Upcoming gigs this source showed before but not now. After two consecutive
    misses, and if no other source still shows them, they're taken down (never deleted)."""
    rows = conn.execute("""
        SELECT DISTINCT e.id, e.slug, e.missing_streak
        FROM events e JOIN sightings s ON s.event_id = e.id
        WHERE s.source_id = %s AND e.event_date >= %s AND e.status = 'scheduled'""",
        (source["id"], today)).fetchall()
    removed = []
    for r in rows:
        if r["id"] in seen_event_ids:
            continue
        streak = r["missing_streak"] + 1
        still_elsewhere = conn.execute("""
            SELECT 1 FROM sightings WHERE event_id = %s AND source_id <> %s
              AND seen_at > now() - interval '3 days' LIMIT 1""", (r["id"], source["id"])).fetchone()
        if streak >= MISSING_RUNS_BEFORE_REMOVAL and not still_elsewhere:
            conn.execute("""UPDATE events SET missing_streak=%s, status='removed', publish_state='held',
                            updated_at=now() WHERE id=%s""", (streak, r["id"]))
            queue(conn, f"/gigs/{r['slug']}")
            removed.append(r["id"])
        else:
            conn.execute("UPDATE events SET missing_streak=%s WHERE id=%s", (streak, r["id"]))
    return removed


def record_run(conn, *, source: dict, status: int | None, items: int | None,
               content_hash: str | None, error: str | None) -> str:
    """Update source health. Returns the new status: ok, degraded or broken."""
    conn.execute("""INSERT INTO crawl_runs (source_id, http_status, item_count, content_hash, error)
                    VALUES (%s,%s,%s,%s,%s)""", (source["id"], status, items, content_hash, error))
    typical = source.get("typical_item_count")
    failures = source.get("consecutive_failures") or 0
    if error or (status and status >= 400):
        failures += 1
        new_status = "broken" if failures >= 3 else "degraded"
    elif items == 0 and typical and typical >= 3:
        failures += 1
        new_status = "degraded"  # page probably changed: don't treat absences as cancellations
    else:
        failures = 0
        new_status = "ok"
        if items is not None:
            typical = items if typical is None else round(0.8 * typical + 0.2 * items, 2)
    conn.execute("""UPDATE sources SET status=%s, consecutive_failures=%s, typical_item_count=%s,
                      last_item_count=%s, last_fetched_at=now(),
                      last_ok_at = CASE WHEN %s = 'ok' THEN now() ELSE last_ok_at END
                    WHERE id=%s""", (new_status, failures, typical, items, new_status, source["id"]))
    return new_status


def update_venue_statuses(conn) -> None:
    """Hide venues with no gigs for 60 days whose sources are all broken; bring them back
    automatically when gigs reappear. Venues are never deleted."""
    conn.execute("""
        UPDATE venues v SET status = 'possibly_closed', updated_at = now()
        WHERE v.status = 'active'
          AND (v.last_gig_seen_at IS NULL OR v.last_gig_seen_at < now() - interval '60 days')
          AND NOT EXISTS (SELECT 1 FROM sources s WHERE s.venue_id = v.id AND s.status IN ('ok','degraded'))
          AND EXISTS (SELECT 1 FROM sources s WHERE s.venue_id = v.id)""")
    conn.execute("""
        UPDATE venues SET status = 'active', updated_at = now()
        WHERE status <> 'active' AND last_gig_seen_at > now() - interval '14 days'""")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)
