"""End-to-end run against a real Postgres (skipped unless TEST_DATABASE_URL is set).

Simulates three daily crawls of one venue page that publishes schema.org events:
day 1 lists two gigs, day 2 one has vanished, day 3 it's still gone -> taken down.
A day where the page breaks (0 items) must not take anything down.
"""
import os
from datetime import date

import pytest

from tourdates import crawl, db, store
from tourdates.fetch import Page

URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_DATABASE_URL to run")
TODAY = date(2026, 11, 29)


def page(events):
    items = ",".join(
        f'{{"@type":"MusicEvent","name":"{n}","startDate":"{d}T19:00:00+11:00",'
        f'"performer":{{"@type":"MusicGroup","name":"{n}"}},"offers":{{"price":"0"}}}}'
        for n, d in events)
    html = f'<script type="application/ld+json">[{items}]</script>'
    return Page("https://example-venue.test/gigs", 200, html, str(hash(html)))


@pytest.fixture()
def conn():
    with db.connect(URL) as c:
        c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
        c.execute((db.db_dir() / "schema.sql").read_text())
        v = c.execute("""INSERT INTO venues (slug, name, suburb) VALUES ('test-venue','Test Venue','Manly')
                         RETURNING *""").fetchone()
        c.execute("""INSERT INTO sources (venue_id, kind, url, trust)
                     VALUES (%s,'venue_page','https://example-venue.test/gigs',0.7)""", (v["id"],))
        yield c
        c.rollback()


def run_day(conn, monkeypatch, events):
    monkeypatch.setattr(crawl, "fetch", lambda url, method="http": page(events))
    conn.execute("UPDATE sources SET last_fetched_at = NULL")
    src = crawl.due_sources(conn)[0]
    return crawl.crawl_page_source(conn, src, TODAY, use_ai=False)


def states(conn):
    return {r["title"]: (r["status"], r["publish_state"]) for r in
            conn.execute("SELECT title, status, publish_state FROM events").fetchall()}


def test_three_day_lifecycle(conn, monkeypatch):
    a, b = ("Walrus", "2026-12-06"), ("Edgecliff", "2026-12-11")
    c, d = ("Kook Joey", "2026-12-19"), ("Myracle", "2026-12-26")
    for _ in range(3):  # build up a typical item count
        assert run_day(conn, monkeypatch, [a, b, c, d]) == "ok"
    # the venue's own structured data is trusted enough to publish
    assert set(states(conn).values()) == {("scheduled", "published")}

    run_day(conn, monkeypatch, [a, c, d])              # Edgecliff missing once: kept
    assert states(conn)["Edgecliff"][0] == "scheduled"

    assert run_day(conn, monkeypatch, []) == "degraded"  # page broke: nothing removed
    assert states(conn)["Walrus"][0] == "scheduled"

    run_day(conn, monkeypatch, [a, c, d])              # missing twice on healthy runs: taken down
    assert states(conn)["Edgecliff"] == ("removed", "held")
    assert states(conn)["Walrus"][0] == "scheduled"


def test_second_source_publishes(conn):
    from tourdates.models import RawGig
    v = conn.execute("SELECT * FROM venues").fetchone()
    first = conn.execute("SELECT * FROM sources").fetchone()
    other = conn.execute("""INSERT INTO sources (venue_id, kind, url, trust)
                            VALUES (%s,'ticketing','https://tickets.test/walrus',0.65) RETURNING *""",
                         (v["id"],)).fetchone()
    gig = crawl.clean(RawGig(date_text="Sun 6 Dec", time_text="3pm", title="Walrus", artists=["Walrus"]), TODAY)
    store.upsert_gig(conn, venue=v, source=first, gig=gig, verified=None, raw={})
    assert states(conn)["Walrus"] == ("scheduled", "tbc")      # one free-text source: to be confirmed
    store.upsert_gig(conn, venue=v, source=other, gig=gig, verified=None, raw={})
    assert states(conn)["Walrus"] == ("scheduled", "published")  # a second source agrees
