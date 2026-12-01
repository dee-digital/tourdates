"use client";

import { useEffect, useState } from "react";
import Link from "@/components/Link";
import VenueMap, { type MapPin } from "./VenueMap";
import { shortDate } from "@/lib/format";

export type VenueRow = {
  slug: string;
  name: string;
  suburb: string;
  region_slug: string;
  upcoming: number;
  next_date: string | null;
};

type Region = { slug: string; name: string; path: string };

/**
 * The venue list, as a plain list or beside a map. In map view the list becomes a sidebar:
 * picking a venue there opens its pin, so the two halves stay in step.
 */
export default function VenueExplorer({
  venues, pins, regions,
}: { venues: VenueRow[]; pins: MapPin[]; regions: Region[] }) {
  const [view, setView] = useState<"list" | "map">("list");
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "map") setView("map");
  }, []);

  useEffect(() => {
    const url = view === "map" ? "?view=map" : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, [view]);

  const mapped = new Set(pins.map((p) => p.slug));

  return (
    <>
      <div className="chip-row views" role="group" aria-label="How to view the venues">
        {(["list", "map"] as const).map((v) => (
          <button key={v} type="button" className="fchip" aria-pressed={view === v} onClick={() => setView(v)}>
            {v === "list" ? "View list" : "View map"}
          </button>
        ))}
      </div>

      {view === "list" ? (
        regions.map((r) => (
          <section key={r.slug} id={r.slug} className="card stack" style={{ marginTop: 20 }}>
            {regions.length > 1 && <h2 className="h2"><Link href={r.path}>{r.name}</Link></h2>}
            <ol className="venue-list">
              {venues.filter((v) => v.region_slug === r.slug).map((v) => (
                <li key={v.slug} className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <span className="what">
                    <Link className="t" href={`/venues/${v.slug}`}>{v.name}</Link>
                    <span className="where">{v.suburb}</span>
                  </span>
                  <span className="entry">{status(v)}</span>
                </li>
              ))}
            </ol>
          </section>
        ))
      ) : (
        <div className="vx-split">
          <aside className="vx-side card" aria-label="Venues">
            <ol className="venue-list">
              {venues.map((v) => (
                <li key={v.slug}>
                  <button
                    type="button"
                    className={`vx-item${focus === v.slug ? " on" : ""}`}
                    disabled={!mapped.has(v.slug)}
                    aria-current={focus === v.slug}
                    onClick={() => setFocus(v.slug)}
                  >
                    <span className={`dot${v.upcoming ? "" : " quiet"}`} aria-hidden="true" />
                    <span className="vx-text">
                      <b>{v.name}</b>
                      <small>{v.suburb} · {status(v)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </aside>
          <div className="vx-map">
            <VenueMap pins={pins} height={560} focus={focus} />
            <p className="src">
              Orange has gigs coming up, grey doesn’t list any online. A number is how many venues are
              grouped there — zoom in, or pick one from the list.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function status(v: VenueRow): string {
  return v.upcoming ? `${v.upcoming} upcoming · next ${shortDate(v.next_date)}` : "No lineups online";
}
