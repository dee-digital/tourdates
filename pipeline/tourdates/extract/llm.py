"""AI extraction for pages with no structured data, poster images and
Instagram posts, plus the second-opinion check that replaces a human reviewer.

Rule for the model: copy what the page says, never guess. Years, times and
weekdays are copied as written; normalise.py and validate.py do the reasoning.
"""
from __future__ import annotations

import json
import re
from typing import Any

from bs4 import BeautifulSoup

from ..config import settings
from ..models import RawGig

MAX_IMAGES = 6
MAX_TEXT_CHARS = 60_000

EXTRACT_TOOL = {
    "name": "record_gigs",
    "description": "Record every live music performance listed in the material.",
    "input_schema": {
        "type": "object",
        "properties": {
            "gigs": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "date_text": {"type": "string", "description": "Date exactly as written, including any weekday, e.g. 'Fri 11 Dec'. Never add a year that isn't written."},
                        "time_text": {"type": "string", "description": "Times exactly as written, e.g. '7pm-9pm', 'doors 7pm'. Empty if none."},
                        "title": {"type": "string", "description": "Event name as written, or the act's name if there is none."},
                        "artists": {"type": "array", "items": {"type": "string"}, "description": "Each act separately, headliner first. Use names exactly as written."},
                        "entry_text": {"type": "string", "description": "Price or 'Free' exactly as written. Empty if not stated."},
                        "ticket_url": {"type": "string"},
                        "venue": {"type": "string", "description": "Venue name as written, if stated."},
                        "description": {"type": "string", "description": "One short factual line about the act or show, from the material only."},
                        "instagram": {"type": "array", "items": {"type": "object", "properties": {"artist": {"type": "string"}, "handle": {"type": "string"}}, "required": ["artist", "handle"]}},
                        "websites": {"type": "array", "items": {"type": "object", "properties": {"artist": {"type": "string"}, "url": {"type": "string"}}, "required": ["artist", "url"]}},
                    },
                    "required": ["date_text", "title", "artists"],
                },
            },
        },
        "required": ["gigs"],
    },
}

EXTRACT_PROMPT = """You are reading a venue's gig listings for a gig guide.
Venue: {venue}
Page: {url}

Record every live music performance (bands, solo acts, DJs, choirs, jazz).
Skip trivia, sport screenings, markets, comedy, hypnotists, raffles and food specials.
Read poster images too: lineups and set times are often only in the poster.
Copy dates, times and prices exactly as written. Do not add or correct a year or weekday.
If a listing names no act (e.g. "live music every Saturday"), skip it.
List each act separately in `artists`.

Material:
{text}
"""

VERIFY_TOOL = {
    "name": "record_checks",
    "description": "Say whether each extracted gig is supported by the page.",
    "input_schema": {
        "type": "object",
        "properties": {
            "checks": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "index": {"type": "integer"},
                        "supported": {"type": "boolean"},
                        "issue": {"type": "string"},
                    },
                    "required": ["index", "supported"],
                },
            }
        },
        "required": ["checks"],
    },
}


def _client():
    import anthropic
    if not settings.anthropic_api_key:
        raise RuntimeError("ANTHROPIC_API_KEY is not set")
    return anthropic.Anthropic(api_key=settings.anthropic_api_key)


def page_to_material(html: str, base_url: str) -> tuple[str, list[str]]:
    """Readable text with links kept inline, plus candidate poster image URLs."""
    from urllib.parse import urljoin

    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "nav", "footer"]):
        tag.decompose()
    for a in soup.find_all("a", href=True):
        href = urljoin(base_url, a["href"])
        if "instagram.com" in href or href.startswith("http"):
            a.append(f" <{href}>")
    images: list[str] = []
    for img in soup.find_all("img"):
        src = img.get("src") or img.get("data-src") or ""
        if not src or src.startswith("data:"):
            continue
        hint = " ".join(str(img.get(k, "")) for k in ("alt", "class", "src")).lower()
        if any(w in hint for w in ("logo", "icon", "avatar", "sprite")):
            continue
        images.append(urljoin(base_url, src))
    text = re.sub(r"\n{3,}", "\n\n", soup.get_text("\n", strip=True))
    return text[:MAX_TEXT_CHARS], images[:MAX_IMAGES]


def _tool_input(response: Any, name: str) -> dict:
    for block in response.content:
        if getattr(block, "type", None) == "tool_use" and block.name == name:
            return block.input
    return {}


def to_raw_gigs(payload: dict, source_url: str) -> list[RawGig]:
    gigs = []
    for g in payload.get("gigs", []):
        gigs.append(RawGig(
            date_text=g.get("date_text", ""),
            time_text=g.get("time_text", "") or "",
            title=g.get("title", "") or ", ".join(g.get("artists", [])),
            artists=g.get("artists", []),
            entry_text=g.get("entry_text", "") or "",
            ticket_url=g.get("ticket_url") or None,
            description=g.get("description") or None,
            instagram_handles={i["artist"]: i["handle"] for i in g.get("instagram", []) if i.get("handle")},
            artist_links={w["artist"]: w["url"] for w in g.get("websites", []) if w.get("url")},
            source_url=source_url,
            venue_text=g.get("venue") or None,
        ))
    return gigs


def extract_with_ai(*, venue: str, url: str, text: str, image_urls: list[str]) -> list[RawGig]:
    content: list[dict] = [{"type": "text", "text": EXTRACT_PROMPT.format(venue=venue, url=url, text=text)}]
    for src in image_urls[:MAX_IMAGES]:
        content.append({"type": "image", "source": {"type": "url", "url": src}})
    response = _client().messages.create(
        model=settings.extract_model,
        max_tokens=8000,
        tools=[EXTRACT_TOOL],
        tool_choice={"type": "tool", "name": "record_gigs"},
        messages=[{"role": "user", "content": content}],
    )
    return to_raw_gigs(_tool_input(response, "record_gigs"), url)


def verify_with_ai(*, text: str, image_urls: list[str], gigs: list[RawGig]) -> list[bool]:
    """Independent second pass: does the page really say this? Unsupported gigs get held."""
    if not gigs:
        return []
    listing = json.dumps([
        {"index": i, "date": g.date_text, "time": g.time_text, "artists": g.artists, "title": g.title}
        for i, g in enumerate(gigs)
    ], ensure_ascii=False)
    prompt = (
        "Below is a venue page and a list of gigs someone extracted from it. For each gig, say "
        "whether the page clearly supports that act playing on that date at this venue. "
        "Mark unsupported if the act, date or venue is not on the page, or the date is ambiguous.\n\n"
        f"Extracted gigs:\n{listing}\n\nPage:\n{text}"
    )
    content: list[dict] = [{"type": "text", "text": prompt}]
    for src in image_urls[:MAX_IMAGES]:
        content.append({"type": "image", "source": {"type": "url", "url": src}})
    response = _client().messages.create(
        model=settings.verify_model,
        max_tokens=4000,
        tools=[VERIFY_TOOL],
        tool_choice={"type": "tool", "name": "record_checks"},
        messages=[{"role": "user", "content": content}],
    )
    checks = {c["index"]: c["supported"] for c in _tool_input(response, "record_checks").get("checks", [])}
    return [bool(checks.get(i, False)) for i in range(len(gigs))]


def find_gig_page(*, venue: str, homepage_url: str, links: list[tuple[str, str]]) -> str | None:
    """Self-healing: when a venue's gig page breaks, pick the new one from its homepage links."""
    listing = "\n".join(f"{text} -> {href}" for text, href in links[:300])
    response = _client().messages.create(
        model=settings.extract_model,
        max_tokens=300,
        messages=[{"role": "user", "content": (
            f"These are the links on {venue}'s homepage ({homepage_url}). Reply with only the one URL "
            f"most likely to list upcoming live music or gigs, or NONE.\n\n{listing}")}],
    )
    answer = "".join(getattr(b, "text", "") for b in response.content).strip()
    m = re.search(r"https?://\S+", answer)
    return m[0].rstrip(".,)") if m else None


IG_PROMPT = """This is an Instagram post by {account}{venue_line}, posted {posted}.
Record any upcoming live music performance it announces. Skip throwbacks, thank-you posts
and posts about past shows. If the post says "tonight", "this Friday" or similar, work out
the date from the posting date and write it with its weekday, e.g. "Fri 4 Dec".
Otherwise copy dates exactly as written. Put the venue in `venue` if the post names one.

Caption:
{caption}
"""


def extract_instagram_post(post, *, account: str, venue: str | None) -> list[RawGig]:
    venue_line = f" (the account of {venue})" if venue else ""
    content: list[dict] = [{"type": "text", "text": IG_PROMPT.format(
        account=account, venue_line=venue_line, posted=post.timestamp[:10] or "recently",
        caption=post.caption[:4000])}]
    for src in post.image_urls[:4]:
        content.append({"type": "image", "source": {"type": "url", "url": src}})
    response = _client().messages.create(
        model=settings.extract_model,
        max_tokens=3000,
        tools=[EXTRACT_TOOL],
        tool_choice={"type": "tool", "name": "record_gigs"},
        messages=[{"role": "user", "content": content}],
    )
    return to_raw_gigs(_tool_input(response, "record_gigs"), post.permalink)
