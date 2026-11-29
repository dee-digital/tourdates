"""Read schema.org Event markup when a page has it: free, exact, no AI needed."""
from __future__ import annotations

import json
from typing import Any

from bs4 import BeautifulSoup

from ..models import RawGig

EVENT_TYPES = {"Event", "MusicEvent", "Festival", "ComedyEvent", "TheaterEvent", "SocialEvent"}


def _walk(node: Any):
    if isinstance(node, list):
        for item in node:
            yield from _walk(item)
    elif isinstance(node, dict):
        yield node
        for key in ("@graph", "itemListElement", "item", "subEvent"):
            if key in node:
                yield from _walk(node[key])


def _types(node: dict) -> set[str]:
    t = node.get("@type", [])
    return set(t if isinstance(t, list) else [t])


def _names(value: Any) -> list[str]:
    if not value:
        return []
    items = value if isinstance(value, list) else [value]
    out = []
    for item in items:
        if isinstance(item, str):
            out.append(item)
        elif isinstance(item, dict) and item.get("name"):
            out.append(item["name"])
    return out


def extract_jsonld(html: str, page_url: str) -> list[RawGig]:
    soup = BeautifulSoup(html, "html.parser")
    gigs: list[RawGig] = []
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except (json.JSONDecodeError, TypeError):
            continue
        for node in _walk(data):
            if not (_types(node) & EVENT_TYPES) or not node.get("startDate"):
                continue
            start = str(node["startDate"])
            date_text, _, time_text = start.partition("T")
            performers = _names(node.get("performer")) or [node.get("name", "")]
            offers = node.get("offers") or {}
            if isinstance(offers, list):
                offers = offers[0] if offers else {}
            price = offers.get("price")
            entry = "Free" if str(price) in ("0", "0.0", "0.00") else (f"${price}" if price else "")
            gigs.append(RawGig(
                date_text=date_text,
                time_text=time_text[:5],
                title=node.get("name") or ", ".join(performers),
                artists=[p for p in performers if p],
                entry_text=entry,
                ticket_url=offers.get("url"),
                description=(node.get("description") or None),
                source_url=node.get("url") or page_url,
                structured=True,
            ))
    return gigs
