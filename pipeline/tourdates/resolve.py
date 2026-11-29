"""Decide whether an act we've just read about is an artist we already know.

Order of evidence: Instagram handle, then exact normalised name, then a close
fuzzy match. Anything uncertain becomes a new artist: a wrong split (two pages
for one band) is far less harmful than a wrong merge (two bands on one page).
"""
from __future__ import annotations

from dataclasses import dataclass

from rapidfuzz import fuzz

from .normalise import name_key, normalise_handle

FUZZY_ACCEPT = 94  # token_sort_ratio on name keys


@dataclass
class KnownArtist:
    id: int
    name: str
    name_key: str
    instagram: str | None
    aliases: tuple[str, ...] = ()


def match_artist(name: str, handle: str | None, known: list[KnownArtist]) -> KnownArtist | None:
    handle = normalise_handle(handle)
    key = name_key(name)
    if not key:
        return None

    if handle:
        for a in known:
            if a.instagram and a.instagram == handle:
                return a

    exact = [a for a in known if a.name_key == key or key in a.aliases]
    if len(exact) == 1:
        a = exact[0]
        # same name but a different Instagram handle = a different act
        if handle and a.instagram and a.instagram != handle:
            return None
        return a
    if len(exact) > 1:
        return None  # ambiguous: keep separate

    best, best_score = None, 0.0
    for a in known:
        score = fuzz.token_sort_ratio(key, a.name_key)
        if score > best_score:
            best, best_score = a, score
    if best and best_score >= FUZZY_ACCEPT and len(key) >= 6:
        if handle and best.instagram and best.instagram != handle:
            return None
        return best
    return None
