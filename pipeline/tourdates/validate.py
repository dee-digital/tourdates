"""Confidence rules that replace a human reviewer.

Publish when sure, publish marked "to be confirmed" when fairly sure,
hold (and recheck next crawl) when not. When in doubt, hold: a missing gig
costs less trust than a wrong one.
"""
from __future__ import annotations

from datetime import date

from .models import CleanGig, Decision, RawGig
from .normalise import parse_date, parse_price, parse_times

PUBLISH_AT = 0.75
TBC_AT = 0.5

PENALTIES = {
    "weekday_mismatch": 0.45,   # 7th Day "Sun 30 Jan", Hotel Steyne "Tuesday 1 January 2027"
    "stale_page": 0.6,          # Bombies homepage showing last year's gigs
    "odd_time": 0.3,            # Bucketty's "6:30am" big band
    "no_date": 1.0,
    "unparsed_date": 1.0,
    "unverified": 0.5,          # second AI pass disagreed with the page
    "no_named_act": 0.2,        # "Evergreen Xmas bands", "Live Mariachi Band"
    "past_event": 1.0,
}


def clean(raw: RawGig, today: date) -> CleanGig:
    pd = parse_date(raw.date_text, today)
    pt = parse_times(raw.time_text)
    pp = parse_price(raw.entry_text)
    flags = list(pd.flags) + list(pt.flags)
    if pd.value and pd.value < today:
        flags.append("past_event")
    return CleanGig(
        title=raw.title.strip(),
        artists=[a.strip() for a in raw.artists if a and a.strip()],
        event_date=pd.value,
        start=pt.start, end=pt.end, doors=pt.doors,
        entry_text=pp.text, price_min=pp.price_min, is_free=pp.is_free,
        ticket_url=raw.ticket_url, description=raw.description,
        instagram_handles=raw.instagram_handles, artist_links=raw.artist_links,
        source_url=raw.source_url, structured=raw.structured, flags=flags,
    )


def mark_stale_page(gigs: list[CleanGig], today: date) -> None:
    """If every dated gig on a page is in the past, the page is stale: flag them all."""
    dated = [g for g in gigs if g.event_date]
    if dated and all(g.event_date < today for g in dated):
        for g in gigs:
            if "stale_page" not in g.flags:
                g.flags.append("stale_page")


GENERIC_ACT_WORDS = ("bands", "band tba", "tba", "tbc", "guests", "various", "mariachi band", "dj tba",
                     "live music", "live band", "resident dj")


def is_generic_act(name: str) -> bool:
    """'Evergreen Xmas bands', 'Live Mariachi Band', 'DJ TBA' aren't acts we can make a page for."""
    low = name.lower()
    return any(w in low for w in GENERIC_ACT_WORDS)


def decide(gig: CleanGig, *, source_trust: float, corroborating_sources: int,
           verified: bool | None) -> Decision:
    reasons: list[str] = []
    score = source_trust
    if gig.structured:
        score += 0.15
        reasons.append("structured_data")
    if corroborating_sources >= 1:
        score += 0.25
        reasons.append(f"corroborated_by_{corroborating_sources}")
    if verified is True:
        score += 0.1
        reasons.append("verified")

    flags = list(gig.flags)
    if verified is False:
        flags.append("unverified")
    if not any(not is_generic_act(a) for a in gig.artists):
        flags.append("no_named_act")
    for f in flags:
        if f in PENALTIES:
            score -= PENALTIES[f]
            reasons.append(f)

    score = round(max(0.0, min(1.0, score)), 3)
    if score >= PUBLISH_AT:
        state = "published"
    elif score >= TBC_AT:
        state = "tbc"
    else:
        state = "held"
    return Decision(score, state, reasons)
