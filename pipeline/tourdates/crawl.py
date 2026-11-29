"""The weekly run. Every source is crawled, checked and written without a human:

  fetch -> extract (JSON-LD, else AI with poster images) -> second AI check
  -> clean dates/times -> stale-page check -> confidence -> store
  -> absence handling (only when the source is healthy) -> source health
  -> self-healing rediscovery for broken sources -> enrichment -> revalidate
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from rapidfuzz import fuzz

from . import genres, store
from .config import settings
from .extract.jsonld import extract_jsonld
from .fetch import BlockedByRobots, fetch
from .models import RawGig
from .normalise import name_key, normalise_handle
from .validate import clean, mark_stale_page

log = logging.getLogger("tourdates")

IG_POST_MAX_AGE_DAYS = 45


def today_local() -> date:
    return datetime.now(settings.timezone).date()


def due_sources(conn, *, only: str | None = None, region: str | None = None) -> list[dict]:
    sql = """SELECT s.*, row_to_json(v) AS venue FROM sources s
             LEFT JOIN venues v ON v.id = s.venue_id
             WHERE s.status <> 'disabled'
               AND (s.last_fetched_at IS NULL
                    OR s.last_fetched_at < now() - make_interval(hours => s.cadence_hours))"""
    params: list = []
    if only:
        sql += " AND (v.slug = %s OR s.url = %s)"
        params += [only, only]
    if region:
        sql += " AND v.region_id = (SELECT id FROM regions WHERE slug = %s)"
        params.append(region)
    return conn.execute(sql + " ORDER BY s.id", params).fetchall()


def _last_hash(conn, source_id: int) -> str | None:
    row = conn.execute("""SELECT content_hash FROM crawl_runs WHERE source_id=%s AND error IS NULL
                          ORDER BY started_at DESC LIMIT 1""", (source_id,)).fetchone()
    return row["content_hash"] if row else None


def _touch_unchanged(conn, source_id: int, today: date) -> int:
    rows = conn.execute("""UPDATE events SET last_checked_at = now(), last_seen_at = now(), missing_streak = 0
                           WHERE event_date >= %s AND status = 'scheduled'
                             AND id IN (SELECT event_id FROM sightings WHERE source_id = %s)
                           RETURNING id""", (today, source_id)).fetchall()
    return len(rows)


def _process(conn, source: dict, venue: dict, raws: list[RawGig], verified: list[bool | None],
             today: date) -> set[int]:
    gigs = [clean(r, today) for r in raws]
    mark_stale_page(gigs, today)
    cache = store.known_artists(conn)
    seen: set[int] = set()
    for raw, gig, ok in zip(raws, gigs, verified):
        if "past_event" in gig.flags and "stale_page" not in gig.flags:
            continue  # yesterday's gig still on the page: nothing to do
        event_id = store.upsert_gig(conn, venue=venue, source=source, gig=gig, verified=ok,
                                    raw=raw.__dict__, cache=cache)
        seen.add(event_id)
    return seen


def crawl_page_source(conn, source: dict, today: date, *, use_ai: bool = True) -> str:
    venue = source["venue"]
    try:
        page = fetch(source["url"], source["fetch_method"])
    except BlockedByRobots:
        store.record_run(conn, source=source, status=None, items=None, content_hash=None,
                         error="blocked by robots.txt")
        conn.execute("UPDATE sources SET status='disabled' WHERE id=%s", (source["id"],))
        return "disabled"
    except httpx.HTTPError as exc:
        return store.record_run(conn, source=source, status=None, items=None, content_hash=None, error=str(exc))

    if page.status >= 400:
        return store.record_run(conn, source=source, status=page.status, items=None,
                                content_hash=page.content_hash, error=f"HTTP {page.status}")

    if page.content_hash == _last_hash(conn, source["id"]) and source["status"] == "ok":
        n = _touch_unchanged(conn, source["id"], today)
        return store.record_run(conn, source=source, status=page.status, items=n,
                                content_hash=page.content_hash, error=None)

    raws = extract_jsonld(page.html, page.url)
    verified: list[bool | None] = [None] * len(raws)
    if not raws and use_ai:
        from .extract.llm import extract_with_ai, page_to_material, verify_with_ai
        text, images = page_to_material(page.html, page.url)
        raws = extract_with_ai(venue=venue["name"], url=page.url, text=text, image_urls=images)
        verified = verify_with_ai(text=text, image_urls=images, gigs=raws) if raws else []

    status = store.record_run(conn, source=source, status=page.status, items=len(raws),
                              content_hash=page.content_hash, error=None)
    seen = _process(conn, source, venue, raws, verified, today)
    if status == "ok":
        # Only a healthy page is trusted to mean "this gig is gone".
        store.mark_missing(conn, source=source, seen_event_ids=seen, today=today)
    return status


def _match_venue(conn, venue_text: str) -> dict | None:
    key = name_key(venue_text)
    if not key:
        return None
    best, best_score = None, 0
    for v in conn.execute("SELECT * FROM venues").fetchall():
        score = max(fuzz.token_set_ratio(key, name_key(v["name"])),
                    fuzz.token_set_ratio(key, name_key(v["name"].split("(")[0])))
        if score > best_score:
            best, best_score = v, score
    return best if best_score >= 90 else None


def crawl_instagram_source(conn, source: dict, today: date) -> str:
    """A venue's or artist's Instagram, via Business Discovery."""
    from .instagram import NotProfessionalAccount, business_discovery, likely_gig_post

    handle = normalise_handle(source["url"])
    try:
        profile = business_discovery(handle)
    except NotProfessionalAccount:
        store.record_run(conn, source=source, status=None, items=None, content_hash=None,
                         error="personal account: not readable through the Graph API")
        conn.execute("UPDATE sources SET status='disabled' WHERE id=%s", (source["id"],))
        return "disabled"
    except Exception as exc:  # noqa: BLE001 - recorded as source health
        return store.record_run(conn, source=source, status=None, items=None, content_hash=None, error=str(exc))

    if source.get("artist_id"):
        from .enrich import save_instagram_posts
        save_instagram_posts(conn, source["artist_id"], profile.posts)
        conn.execute("""UPDATE artists SET website = COALESCE(website, %s), bio = COALESCE(bio, %s)
                        WHERE id = %s""", (profile.website, profile.biography, source["artist_id"]))

    cutoff = datetime.now(timezone.utc) - timedelta(days=IG_POST_MAX_AGE_DAYS)
    posts = [p for p in profile.posts if likely_gig_post(p)
             and (not p.timestamp or datetime.fromisoformat(p.timestamp.replace("+0000", "+00:00")) >= cutoff)]
    found = 0
    if posts and settings.anthropic_api_key:
        from .extract.llm import extract_instagram_post
        for post in posts:
            raws = extract_instagram_post(post, account=profile.name or handle,
                                          venue=(source["venue"] or {}).get("name"))
            for raw in raws:
                venue = source["venue"]
                if not venue:  # artist account: only keep gigs at venues we know
                    venue = _match_venue(conn, raw.venue_text or "")
                    if not venue:
                        continue
                if source.get("artist_id") and not raw.artists:
                    raw.artists = [profile.name or handle]
                _process(conn, source, venue, [raw], [None], today)
                found += 1
    # Instagram never triggers removals: venues don't delete old posts when gigs change.
    return store.record_run(conn, source=source, status=200, items=found, content_hash=None, error=None)


def rediscover(conn, source: dict) -> str | None:
    """A gig page that keeps failing: look for its replacement on the venue's homepage."""
    venue = source["venue"]
    if not (venue and source["url"]) or not settings.anthropic_api_key:
        return None
    home = venue.get("website") or f"{urlparse(source['url']).scheme}://{urlparse(source['url']).netloc}/"
    try:
        page = fetch(home, source["fetch_method"])
    except Exception:  # noqa: BLE001
        return None
    soup = BeautifulSoup(page.html, "html.parser")
    links = [(a.get_text(" ", strip=True), urljoin(home, a["href"])) for a in soup.find_all("a", href=True)]
    from .extract.llm import find_gig_page
    new_url = find_gig_page(venue=venue["name"], homepage_url=home, links=links)
    if new_url and new_url != source["url"]:
        exists = conn.execute("SELECT 1 FROM sources WHERE kind=%s AND url=%s",
                              (source["kind"], new_url)).fetchone()
        if not exists:
            conn.execute("""UPDATE sources SET url=%s, status='ok', consecutive_failures=0,
                              typical_item_count=NULL WHERE id=%s""", (new_url, source["id"]))
            log.info("rediscovered %s -> %s", source["url"], new_url)
            return new_url
    return None


def enrich_due_artists(conn, limit: int = 50) -> int:
    from .enrich import enrich_artist, save_enrichment
    rows = conn.execute("""SELECT * FROM artists
                           WHERE enriched_at IS NULL OR enriched_at < now() - interval '30 days'
                           ORDER BY enriched_at NULLS FIRST LIMIT %s""", (limit,)).fetchall()
    with httpx.Client(timeout=30) as client:
        for a in rows:
            try:
                save_enrichment(conn, a["id"], enrich_artist(a, client), a["slug"])
            except Exception as exc:  # noqa: BLE001 - one bad artist mustn't stop the run
                log.warning("enrich %s failed: %s", a["slug"], exc)
                conn.execute("UPDATE artists SET enriched_at = now() WHERE id = %s", (a["id"],))
    return len(rows)


def ensure_artist_instagram_sources(conn) -> None:
    conn.execute("""INSERT INTO sources (artist_id, kind, url, fetch_method, trust, cadence_hours)
                    SELECT id, 'instagram', instagram, 'instagram', 0.55, 72 FROM artists
                    WHERE instagram IS NOT NULL
                    ON CONFLICT (kind, url) DO NOTHING""")


def handle_reports(conn) -> None:
    """A visitor's "something's wrong" click makes the gig's sources due again now."""
    conn.execute("""UPDATE sources SET last_fetched_at = NULL WHERE id IN (
                      SELECT DISTINCT s.source_id FROM reports r JOIN sightings s ON s.event_id = r.event_id
                      WHERE r.handled_at IS NULL)""")
    conn.execute("UPDATE reports SET handled_at = now() WHERE handled_at IS NULL")


def flush_revalidation(conn) -> int:
    paths = [r["path"] for r in conn.execute("SELECT path FROM revalidate_queue").fetchall()]
    if not paths or not settings.revalidate_secret:
        return 0
    paths += ["/", "/gigs", "/venues", "/genres", "/sitemap.xml"]
    paths += [f"/{r['city_slug']}/{r['slug']}" for r in conn.execute("SELECT city_slug, slug FROM regions").fetchall()]
    for i in range(0, len(paths), 100):
        httpx.post(f"{settings.site_url}/api/revalidate", timeout=60,
                   headers={"Authorization": f"Bearer {settings.revalidate_secret}"},
                   json={"paths": paths[i:i + 100]}).raise_for_status()
    conn.execute("DELETE FROM revalidate_queue WHERE path = ANY(%s)", (paths,))
    return len(paths)


def run(conn, *, only: str | None = None, region: str | None = None, use_ai: bool = True,
        enrich: bool = True) -> dict:
    today = today_local()
    handle_reports(conn)
    ensure_artist_instagram_sources(conn)
    summary = {"sources": 0, "ok": 0, "degraded": 0, "broken": 0, "disabled": 0, "rediscovered": 0}
    for source in due_sources(conn, only=only, region=region):
        summary["sources"] += 1
        try:
            if source["fetch_method"] == "instagram":
                if not settings.ig_access_token:
                    continue
                status = crawl_instagram_source(conn, source, today)
            elif source["fetch_method"] == "email":
                continue  # handled by the inbound email webhook, not the crawler
            else:
                status = crawl_page_source(conn, source, today, use_ai=use_ai)
        except Exception as exc:  # noqa: BLE001
            log.exception("source %s failed", source["url"])
            status = store.record_run(conn, source=source, status=None, items=None,
                                      content_hash=None, error=repr(exc))
        summary[status] = summary.get(status, 0) + 1
        if status == "broken" and use_ai and rediscover(conn, source):
            summary["rediscovered"] += 1
        conn.commit()
    store.update_venue_statuses(conn)
    if enrich:
        summary["enriched"] = enrich_due_artists(conn)
    summary["genres"] = genres.assign(conn)
    summary["revalidated"] = flush_revalidation(conn)
    return summary
