"""Command line: `tourdates migrate | seed | crawl | enrich | genres | bios | status`."""
from __future__ import annotations

import argparse
import json
import logging

from . import bios, crawl, db, genres, seed


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="tourdates")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("migrate", help="create tables")
    sd = sub.add_parser("seed", help="load every region's research (db/seed)")
    sd.add_argument("--region", help="only this region's folder, e.g. northern-beaches")
    c = sub.add_parser("crawl", help="the weekly run")
    c.add_argument("--only", help="venue slug or source URL")
    c.add_argument("--region", help="only this region's venues, e.g. northern-beaches")
    c.add_argument("--no-ai", action="store_true", help="structured data only (no API costs)")
    c.add_argument("--no-enrich", action="store_true")
    sub.add_parser("enrich", help="find websites, YouTube, Spotify for artists")
    sub.add_parser("genres", help="give every artist a genre for the filter")
    sub.add_parser("bios", help="give every artist a sourced description")
    sub.add_parser("status", help="source health and publish counts")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    if args.cmd == "migrate":
        db.migrate()
        print("schema applied")
        return
    with db.connect() as conn:
        if args.cmd == "seed":
            result = seed.seed(conn, crawl.today_local(), region=args.region)
        elif args.cmd == "crawl":
            result = crawl.run(conn, only=args.only, region=args.region, use_ai=not args.no_ai, enrich=not args.no_enrich)
        elif args.cmd == "enrich":
            result = {"enriched": crawl.enrich_due_artists(conn)}
        elif args.cmd == "genres":
            result = genres.assign(conn)
        elif args.cmd == "bios":
            result = bios.assign(conn)
        else:
            result = {
                "sources": conn.execute("SELECT status, count(*) AS n FROM sources GROUP BY status").fetchall(),
                "events": conn.execute("""SELECT publish_state, count(*) AS n FROM events
                                          WHERE status='scheduled' GROUP BY publish_state""").fetchall(),
            }
        print(json.dumps(result, indent=2, default=str))


if __name__ == "__main__":
    main()
