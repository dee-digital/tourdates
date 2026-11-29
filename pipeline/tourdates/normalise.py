"""Turn the messy dates, times and prices venues publish into clean values.

Every function returns the value *and* the reasons it might be wrong, so the
confidence rules in validate.py can decide whether to publish without a human.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, time, timedelta

WEEKDAYS = {
    "mon": 0, "monday": 0, "tue": 1, "tues": 1, "tuesday": 1, "wed": 2, "wednesday": 2,
    "thu": 3, "thur": 3, "thurs": 3, "thursday": 3, "fri": 4, "friday": 4,
    "sat": 5, "saturday": 5, "sun": 6, "sunday": 6,
}
MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4,
    "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9, "oct": 10, "october": 10, "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


@dataclass
class ParsedDate:
    value: date | None
    flags: list[str] = field(default_factory=list)


@dataclass
class ParsedTimes:
    start: time | None = None
    end: time | None = None
    doors: time | None = None
    flags: list[str] = field(default_factory=list)


@dataclass
class ParsedPrice:
    text: str | None
    price_min: float | None
    is_free: bool | None


def _clean(text: str) -> str:
    text = unicodedata.normalize("NFKC", text or "")
    text = text.replace("–", "-").replace("—", "-")
    return re.sub(r"\s+", " ", text).strip()


def parse_date(text: str, today: date, *, lookback_days: int = 7) -> ParsedDate:
    """Parse '11 Dec', 'Fri 11 Dec', 'Thursday 3 December', '2026-12-11',
    '11/12/2026' (Australian order), 'Sun 30 Jan'.

    Without a year we pick the next occurrence on or after (today - lookback_days).
    When a weekday is given it must agree with the chosen year; if no nearby year
    matches we keep the nearest date and flag `weekday_mismatch` so the event is held.
    """
    t = _clean(text).lower()
    if not t:
        return ParsedDate(None, ["no_date"])

    m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", t)
    if m:
        return ParsedDate(date(int(m[1]), int(m[2]), int(m[3])))

    m = re.search(r"\b(\d{1,2})/(\d{1,2})/(\d{2,4})\b", t)
    if m:  # Australian day/month/year
        year = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
        return ParsedDate(date(year, int(m[2]), int(m[1])))

    weekday = None
    for word in re.findall(r"[a-z]+", t):
        if word in WEEKDAYS:
            weekday = WEEKDAYS[word]
            break

    day = month = year = None
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:,?\s+(\d{4}))?", t)
    if m and m[2] in MONTHS:
        day, month, year = int(m[1]), MONTHS[m[2]], (int(m[3]) if m[3] else None)
    else:
        m = re.search(r"\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?", t)
        if m and m[1] in MONTHS:
            month, day, year = MONTHS[m[1]], int(m[2]), (int(m[3]) if m[3] else None)
    if day is None:
        return ParsedDate(None, ["unparsed_date"])

    flags: list[str] = []
    if year is not None:
        d = date(year, month, day)
        if weekday is not None and d.weekday() != weekday:
            flags.append("weekday_mismatch")
        return ParsedDate(d, flags)

    floor = today - timedelta(days=lookback_days)
    candidates = []
    for y in (today.year - 1, today.year, today.year + 1, today.year + 2):
        try:
            candidates.append(date(y, month, day))
        except ValueError:  # 29 Feb
            continue
    upcoming = [c for c in candidates if c >= floor]
    if not upcoming:
        return ParsedDate(None, ["unparsed_date"])

    if weekday is None:
        flags.append("year_inferred")
        return ParsedDate(upcoming[0], flags)

    # The weekday must match the *next* occurrence. Jumping a year to make it fit
    # (30 Jan 2028 is a Sunday) would publish a typo as a gig 14 months away.
    if upcoming[0].weekday() == weekday:
        return ParsedDate(upcoming[0], flags)
    flags.append("weekday_mismatch")
    return ParsedDate(upcoming[0], flags)


_TIME = r"(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?"


def _to_time(h: str, mnt: str | None, ampm: str | None, default_pm: bool) -> time | None:
    hour, minute = int(h), int(mnt or 0)
    if hour > 23 or minute > 59:
        return None
    if ampm == "pm" and hour < 12:
        hour += 12
    elif ampm == "am" and hour == 12:
        hour = 0
    elif ampm is None and default_pm and 1 <= hour <= 11:
        hour += 12  # gig listings without am/pm almost always mean evening
    return time(hour, minute)


def parse_times(text: str) -> ParsedTimes:
    """Parse '7pm-9pm', '1:30pm - 4:30pm', 'From 7pm', '11:30pm (doors 7pm)',
    '8pm-2am', '6:30am-10pm', '20:30'."""
    t = _clean(text).lower()
    out = ParsedTimes()
    if not t:
        return out

    doors = re.search(r"doors?\s*(?:open\s*)?(?:at\s*)?" + _TIME, t)
    if doors:
        out.doors = _to_time(doors[1], doors[2], doors[3], True)
        t = t.replace(doors[0], " ")

    rng = re.search(_TIME + r"\s*(?:-|to|until|till)\s*" + _TIME, t)
    if rng:
        end_ampm = rng[6]
        start_ampm = rng[3] or end_ampm  # "7-9pm"
        out.start = _to_time(rng[1], rng[2], start_ampm, True)
        out.end = _to_time(rng[4], rng[5], end_ampm, True)
    else:
        single = re.search(_TIME, t)
        if single and (single[3] or single[2] or "from" in t):
            out.start = _to_time(single[1], single[2], single[3], True)

    if out.start and not (time(10, 0) <= out.start or out.start <= time(3, 0)):
        out.flags.append("odd_time")  # e.g. a band listed at 6:30am
    return out


def parse_price(text: str | None) -> ParsedPrice:
    t = _clean(text or "")
    if not t:
        return ParsedPrice(None, None, None)
    low = t.lower()
    if re.search(r"\bfree\b", low):
        return ParsedPrice(t, 0.0, True)
    amounts = [float(a.replace(",", "")) for a in re.findall(r"\$\s?(\d[\d,]*(?:\.\d{1,2})?)", t)]
    if amounts:
        return ParsedPrice(t, min(amounts), False)
    return ParsedPrice(t, None, None)


def name_key(name: str) -> str:
    """Normalise an act's name for matching: 'The Q.C. Collective' -> 'qc collective'."""
    t = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    t = t.replace("&", " and ")
    t = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", t)          # drop "[US]", "(DJ set)"
    t = re.sub(r"(?<=\b[a-z])\.(?=[a-z]\b)", "", t)        # q.c. -> qc
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    t = re.sub(r"^the\s+", "", t.strip())
    return re.sub(r"\s+", " ", t).strip()


def slugify(text: str) -> str:
    t = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    t = t.replace("&", " and ")
    t = re.sub(r"['\u2019.]", "", t)  # "Bucketty's" -> buckettys, "Q.C." -> qc
    t = re.sub(r"[^a-z0-9]+", "-", t)
    return t.strip("-") or "item"


def normalise_handle(handle: str | None) -> str | None:
    if not handle:
        return None
    h = handle.strip()
    h = re.sub(r"^https?://(www\.)?instagram\.com/", "", h)
    h = h.strip("/@ ").split("/")[0].split("?")[0]
    return h.lower() or None
