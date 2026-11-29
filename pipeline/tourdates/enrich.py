"""Artist enrichment: official website, YouTube, Spotify and Instagram embeds.

We never copy photos or videos. We store IDs and links to the band's own
channels and show them with the platforms' official embeds, which keeps
credit and control with the artist and stays inside each platform's terms.

Every match is checked automatically before it's saved:
- a website must mention the artist's name (or link to their Instagram);
- a YouTube channel or Spotify artist must have a matching name, and if we
  know the band's Instagram or website, the channel should link to it;
  otherwise the name must be distinctive (not "Jam" or "Sonic").
Unverified matches are discarded, not published.
"""
from __future__ import annotations

import base64
import re
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup
from rapidfuzz import fuzz

from .config import settings
from .normalise import name_key, normalise_handle

SOCIAL_HOSTS = ("instagram.com", "facebook.com", "linktr.ee", "tiktok.com", "youtube.com",
                "spotify.com", "bandcamp.com", "soundcloud.com", "x.com", "twitter.com")
GENERIC_NAMES = {"jam", "sonic", "home", "echo", "the band", "duo", "trio", "acoustic", "live"}


@dataclass
class Enrichment:
    website: str | None = None
    youtube_channel_id: str | None = None
    youtube_videos: list[tuple[str, str, str]] | None = None   # (video_id, title, published_at)
    spotify_artist_id: str | None = None
    genres: list[str] | None = None
    links: dict[str, str] | None = None                       # bandcamp/soundcloud found on site


def _distinctive(name: str) -> bool:
    key = name_key(name)
    return key not in GENERIC_NAMES and (len(key) >= 8 or len(key.split()) >= 2)


def _names_match(a: str, b: str) -> bool:
    return fuzz.token_sort_ratio(name_key(a), name_key(b)) >= 92


def is_official_site_candidate(url: str | None) -> bool:
    if not url:
        return False
    host = urlparse(url if "//" in url else f"https://{url}").netloc.lower()
    return bool(host) and not any(h in host for h in SOCIAL_HOSTS)


def verify_website(url: str, artist_name: str, instagram: str | None,
                   client: httpx.Client) -> tuple[bool, dict[str, str]]:
    """Fetch the site; it counts if it names the act or links to their Instagram.
    Also returns music links (Bandcamp, SoundCloud, YouTube, Spotify) found on it."""
    try:
        resp = client.get(url, follow_redirects=True, timeout=20,
                          headers={"User-Agent": settings.user_agent})
    except httpx.HTTPError:
        return False, {}
    if resp.status_code >= 400:
        return False, {}
    soup = BeautifulSoup(resp.text, "html.parser")
    text = name_key(" ".join([soup.title.get_text() if soup.title else "", soup.get_text(" ")[:20000]]))
    hrefs = [a["href"] for a in soup.find_all("a", href=True)]
    ok = name_key(artist_name) in text
    if instagram and any(normalise_handle(h) == instagram for h in hrefs if "instagram.com" in h):
        ok = True
    links: dict[str, str] = {}
    for h in hrefs:
        for host, kind in (("bandcamp.com", "bandcamp"), ("soundcloud.com", "soundcloud"),
                           ("youtube.com/channel/", "youtube_channel"), ("youtube.com/@", "youtube_handle"),
                           ("open.spotify.com/artist/", "spotify_artist")):
            if host in h and kind not in links:
                links[kind] = h
    return ok, links


# ---- YouTube Data API v3 ----------------------------------------------------

def youtube_find_channel(artist_name: str, proof: list[str], client: httpx.Client) -> str | None:
    if not settings.youtube_api_key:
        return None
    r = client.get("https://www.googleapis.com/youtube/v3/search", params={
        "part": "snippet", "type": "channel", "q": artist_name, "maxResults": 5,
        "regionCode": "AU", "key": settings.youtube_api_key}).json()
    for item in r.get("items", []):
        title = item["snippet"]["channelTitle"]
        cid = item["snippet"]["channelId"]
        if not _names_match(title, artist_name):
            continue
        if proof:
            ch = client.get("https://www.googleapis.com/youtube/v3/channels", params={
                "part": "snippet,brandingSettings", "id": cid, "key": settings.youtube_api_key}).json()
            blob = str(ch).lower()
            if any(p.lower() in blob for p in proof):
                return cid
        elif _distinctive(artist_name):
            return cid
    return None


def youtube_latest_videos(channel_id: str, client: httpx.Client, n: int = 3) -> list[tuple[str, str, str]]:
    uploads = "UU" + channel_id[2:]  # a channel's uploads playlist
    r = client.get("https://www.googleapis.com/youtube/v3/playlistItems", params={
        "part": "snippet", "playlistId": uploads, "maxResults": n, "key": settings.youtube_api_key}).json()
    out = []
    for item in r.get("items", []):
        s = item["snippet"]
        vid = s.get("resourceId", {}).get("videoId")
        if vid:
            out.append((vid, s.get("title", ""), s.get("publishedAt", "")))
    return out


# ---- Spotify Web API ----------------------------------------------------------

def _spotify_token(client: httpx.Client) -> str | None:
    if not (settings.spotify_client_id and settings.spotify_client_secret):
        return None
    auth = base64.b64encode(f"{settings.spotify_client_id}:{settings.spotify_client_secret}".encode()).decode()
    r = client.post("https://accounts.spotify.com/api/token", data={"grant_type": "client_credentials"},
                    headers={"Authorization": f"Basic {auth}"}).json()
    return r.get("access_token")


def spotify_find_artist(artist_name: str, client: httpx.Client) -> tuple[str, list[str]] | None:
    token = _spotify_token(client)
    if not token:
        return None
    r = client.get("https://api.spotify.com/v1/search", params={
        "q": artist_name, "type": "artist", "limit": 5, "market": "AU"},
        headers={"Authorization": f"Bearer {token}"}).json()
    exact = [a for a in r.get("artists", {}).get("items", []) if _names_match(a["name"], artist_name)]
    # Several artists with the same name worldwide: too risky, skip.
    if len(exact) == 1 and _distinctive(artist_name):
        return exact[0]["id"], exact[0].get("genres", [])
    return None


# ---- Orchestration -------------------------------------------------------------

def enrich_artist(artist: dict, client: httpx.Client | None = None) -> Enrichment:
    http = client or httpx.Client(timeout=30)
    result = Enrichment(links={})
    name, ig = artist["name"], artist.get("instagram")

    site = artist.get("website")
    if is_official_site_candidate(site):
        ok, links = verify_website(site, name, ig, http)
        if ok:
            result.website = site
            result.links = links
    m = re.search(r"open\.spotify\.com/artist/([A-Za-z0-9]{22})", str(result.links))
    if m:
        result.spotify_artist_id = m[1]
    m = re.search(r"youtube\.com/channel/(UC[\w-]{22})", str(result.links))
    if m:
        result.youtube_channel_id = m[1]

    proof = [p for p in (ig, urlparse(result.website).netloc if result.website else None) if p]
    if not result.youtube_channel_id:
        result.youtube_channel_id = youtube_find_channel(name, proof, http)
    if result.youtube_channel_id and settings.youtube_api_key:
        result.youtube_videos = youtube_latest_videos(result.youtube_channel_id, http)
    if not result.spotify_artist_id:
        found = spotify_find_artist(name, http)
        if found:
            result.spotify_artist_id, result.genres = found
    return result


def save_enrichment(conn, artist_id: int, e: Enrichment, slug: str) -> None:
    conn.execute("""UPDATE artists SET website = COALESCE(%s, website),
                      youtube_channel_id = COALESCE(%s, youtube_channel_id),
                      spotify_artist_id = COALESCE(%s, spotify_artist_id),
                      genres = CASE WHEN %s::text[] IS NOT NULL AND cardinality(%s::text[]) > 0
                                    THEN %s::text[] ELSE genres END,
                      enriched_at = now(), updated_at = now()
                    WHERE id = %s""",
                 (e.website, e.youtube_channel_id, e.spotify_artist_id,
                  e.genres, e.genres, e.genres, artist_id))
    if e.spotify_artist_id:
        conn.execute("""INSERT INTO artist_media (artist_id, kind, external_id, source)
                        VALUES (%s,'spotify_artist',%s,'spotify') ON CONFLICT DO NOTHING""",
                     (artist_id, e.spotify_artist_id))
    for vid, title, published in e.youtube_videos or []:
        conn.execute("""INSERT INTO artist_media (artist_id, kind, external_id, title, published_at, source)
                        VALUES (%s,'youtube_video',%s,%s,NULLIF(%s,'')::timestamptz,'youtube')
                        ON CONFLICT DO NOTHING""", (artist_id, vid, title, published))
    for kind in ("bandcamp", "soundcloud"):
        if e.links and e.links.get(kind):
            conn.execute("""INSERT INTO artist_media (artist_id, kind, external_id, source)
                            VALUES (%s,%s,%s,'website') ON CONFLICT DO NOTHING""",
                         (artist_id, kind, e.links[kind]))
    conn.execute("INSERT INTO revalidate_queue (path) VALUES (%s) ON CONFLICT (path) DO UPDATE "
                 "SET queued_at = now()", (f"/artists/{slug}",))


def save_instagram_posts(conn, artist_id: int, posts) -> None:
    """Keep permalinks to the band's recent posts for official Instagram embeds."""
    for p in posts[:6]:
        m = re.search(r"instagram\.com/(?:p|reel)/([\w-]+)", p.permalink or "")
        if not m:
            continue
        conn.execute("""INSERT INTO artist_media (artist_id, kind, external_id, title, published_at, source)
                        VALUES (%s,'instagram_post',%s,%s,NULLIF(%s,'')::timestamptz,'instagram')
                        ON CONFLICT DO NOTHING""",
                     (artist_id, m[1], (p.caption or "")[:140], p.timestamp))
