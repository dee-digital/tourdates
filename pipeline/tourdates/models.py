"""Shapes passed between pipeline stages."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, time


@dataclass
class RawGig:
    """What an extractor read off a page, before any cleaning."""
    date_text: str
    title: str
    artists: list[str]
    time_text: str = ""
    entry_text: str = ""
    ticket_url: str | None = None
    description: str | None = None
    instagram_handles: dict[str, str] = field(default_factory=dict)  # artist name -> handle
    artist_links: dict[str, str] = field(default_factory=dict)       # artist name -> website
    source_url: str | None = None
    venue_text: str | None = None   # venue as written (artist Instagram posts)
    structured: bool = False   # came from schema.org JSON-LD rather than free text


@dataclass
class CleanGig:
    title: str
    artists: list[str]
    event_date: date | None
    start: time | None
    end: time | None
    doors: time | None
    entry_text: str | None
    price_min: float | None
    is_free: bool | None
    ticket_url: str | None
    description: str | None
    instagram_handles: dict[str, str]
    artist_links: dict[str, str]
    source_url: str | None
    structured: bool
    flags: list[str] = field(default_factory=list)


@dataclass
class Decision:
    confidence: float
    publish_state: str          # published | tbc | held
    reasons: list[str]
