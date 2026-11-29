"""Instagram via the official Graph API (Business Discovery).

Reads public profile info and recent posts of *professional* (Business/Creator)
accounts, which covers most venues and many bands. Needs our own Instagram
business account linked to a Facebook Page, a Meta app with instagram_basic
and instagram_manage_insights (or the Instagram API with Instagram Login
equivalent), and Meta app review. Personal accounts return an error: we
record that and move on. Stories are not available through the API.

Posts are turned into gigs by the same AI extractor used for venue pages
(caption text plus the post image), so flyers posted to Instagram count.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import httpx

from .config import settings

FIELDS = ("username,name,biography,website,followers_count,profile_picture_url,"
          "media.limit({limit}){{id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,"
          "children{{media_type,media_url}}}}")


class NotProfessionalAccount(Exception):
    """The handle is personal (or doesn't exist): Business Discovery can't read it."""


@dataclass
class IgPost:
    id: str
    caption: str
    media_type: str
    image_urls: list[str]
    permalink: str
    timestamp: str


@dataclass
class IgProfile:
    username: str
    name: str | None
    biography: str | None
    website: str | None
    followers_count: int | None
    posts: list[IgPost] = field(default_factory=list)


def business_discovery(handle: str, limit: int = 12, client: httpx.Client | None = None) -> IgProfile:
    if not (settings.ig_user_id and settings.ig_access_token):
        raise RuntimeError("IG_USER_ID and IG_ACCESS_TOKEN must be set for Instagram")
    fields = f"business_discovery.username({handle}){{{FIELDS.format(limit=limit)}}}"
    url = f"https://graph.facebook.com/{settings.graph_api_version}/{settings.ig_user_id}"
    http = client or httpx.Client(timeout=30)
    resp = http.get(url, params={"fields": fields, "access_token": settings.ig_access_token})
    data = resp.json()
    if "error" in data:
        err = data["error"]
        # 110 / subcode 2207013: user not found or not a professional account
        if err.get("code") in (110, 100) or err.get("error_subcode") == 2207013:
            raise NotProfessionalAccount(handle)
        raise RuntimeError(f"Graph API error for @{handle}: {err.get('message')}")
    return parse_profile(data["business_discovery"])


def parse_profile(bd: dict) -> IgProfile:
    posts = []
    for m in (bd.get("media") or {}).get("data", []):
        images = []
        if m.get("media_type") == "CAROUSEL_ALBUM":
            for c in (m.get("children") or {}).get("data", []):
                if c.get("media_type") == "IMAGE" and c.get("media_url"):
                    images.append(c["media_url"])
        elif m.get("media_type") == "VIDEO":
            if m.get("thumbnail_url"):
                images.append(m["thumbnail_url"])
        elif m.get("media_url"):
            images.append(m["media_url"])
        posts.append(IgPost(m["id"], m.get("caption") or "", m.get("media_type", ""),
                            images[:4], m.get("permalink", ""), m.get("timestamp", "")))
    return IgProfile(bd.get("username", ""), bd.get("name"), bd.get("biography"),
                     bd.get("website"), bd.get("followers_count"), posts)


GIG_WORDS = ("live", "gig", "tonight", "playing", "tickets", "band", "dj", "set", "show",
             "tour", "music", "acoustic", "jazz", "duo", "trio", "this friday", "this saturday",
             "this sunday", "lineup", "line up")


def likely_gig_post(post: IgPost) -> bool:
    """Cheap filter before paying for AI extraction: skip food photos and memes."""
    cap = post.caption.lower()
    return any(w in cap for w in GIG_WORDS)
