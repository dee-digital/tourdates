"""Polite fetching: robots.txt, a per-host delay, and a headless browser for
JavaScript-rendered calendars like Bucketty's."""
from __future__ import annotations

import hashlib
import time
import urllib.robotparser
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from .config import settings

_robots: dict[str, urllib.robotparser.RobotFileParser] = {}
_last_hit: dict[str, float] = {}


@dataclass
class Page:
    url: str
    status: int
    html: str
    content_hash: str


class BlockedByRobots(Exception):
    pass


def content_fingerprint(html: str) -> str:
    """Hash what a visitor sees (text and image addresses), not the raw HTML, so hidden
    tokens and tracking code that change on every load don't count as a change."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "meta", "link"]):
        tag.decompose()
    text = " ".join(soup.get_text(" ").split())
    imgs = " ".join(sorted(i.get("src", "") for i in soup.find_all("img")))
    return hashlib.sha256(f"{text}|{imgs}".encode()).hexdigest()


def _allowed(url: str) -> bool:
    parts = urlparse(url)
    base = f"{parts.scheme}://{parts.netloc}"
    rp = _robots.get(base)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            resp = httpx.get(f"{base}/robots.txt", timeout=15,
                             headers={"User-Agent": settings.user_agent}, follow_redirects=True)
            rp.parse(resp.text.splitlines() if resp.status_code == 200 else [])
        except httpx.HTTPError:
            rp.parse([])
        _robots[base] = rp
    return rp.can_fetch(settings.user_agent, url)


def _throttle(url: str) -> None:
    host = urlparse(url).netloc
    wait = settings.request_delay_s - (time.monotonic() - _last_hit.get(host, 0))
    if wait > 0:
        time.sleep(wait)
    _last_hit[host] = time.monotonic()


def fetch_http(url: str) -> Page:
    if not _allowed(url):
        raise BlockedByRobots(url)
    _throttle(url)
    resp = httpx.get(url, timeout=30, follow_redirects=True,
                     headers={"User-Agent": settings.user_agent, "Accept-Language": "en-AU"})
    html = resp.text
    return Page(str(resp.url), resp.status_code, html, content_fingerprint(html))


def fetch_browser(url: str, wait_ms: int = 4000) -> Page:
    """Render with Chromium. Waits for network idle so 'Loading upcoming events…' resolves."""
    if not _allowed(url):
        raise BlockedByRobots(url)
    _throttle(url)
    from playwright.sync_api import sync_playwright  # optional dependency

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(user_agent=settings.user_agent, locale="en-AU")
        resp = page.goto(url, wait_until="networkidle", timeout=45000)
        page.wait_for_timeout(wait_ms)
        html = page.content()
        status = resp.status if resp else 0
        browser.close()
    return Page(url, status, html, content_fingerprint(html))


def fetch(url: str, method: str = "http") -> Page:
    return fetch_browser(url) if method == "browser" else fetch_http(url)
