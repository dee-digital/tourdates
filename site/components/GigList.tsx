import Link from "next/link";
import type { Gig } from "@/lib/queries";
import { entryLabel, longDate, shortDate, timeRange } from "@/lib/format";

/** A gig line: always real links to the gig, its acts and its venue, so crawlers can follow them. */
export function GigRow({ g, hideVenue, showDate }: { g: Gig; hideVenue?: boolean; showDate?: boolean }) {
  const acts = g.artists.filter((a) => a.name !== g.title);
  return (
    <li className="gig-row">
      <span className="when">
        {showDate ? shortDate(g.event_date) : timeRange(g.start_time, g.end_time) || "Time TBC"}
      </span>
      <span className="what">
        <Link className="t" href={`/gigs/${g.slug}`}>{g.title}</Link>
        {acts.length > 0 && (
          <span className="where">
            {acts.map((a, i) => (
              <span key={a.slug}>{i > 0 && ", "}<Link href={`/artists/${a.slug}`}>{a.name}</Link></span>
            ))}
          </span>
        )}
        {!hideVenue && (
          <span className="where">
            <Link href={`/venues/${g.venue_slug}`}>{g.venue_name}</Link>, {g.suburb}
            {showDate && g.start_time ? ` · ${timeRange(g.start_time, g.end_time)}` : ""}
          </span>
        )}
        {g.publish_state === "tbc" && <span><span className="tbc">Details to be confirmed</span></span>}
      </span>
      <span className="entry">{entryLabel(g)}</span>
    </li>
  );
}

export function GigsByDay({ gigs, hideVenue, empty }: { gigs: Gig[]; hideVenue?: boolean; empty?: string }) {
  if (!gigs.length) return <p className="src">{empty ?? "No upcoming gigs found yet."}</p>;
  const days = new Map<string, Gig[]>();
  for (const g of gigs) {
    const key = g.event_date ?? "tbc";
    days.set(key, [...(days.get(key) ?? []), g]);
  }
  return (
    <div className="stack" style={{ gap: 26 }}>
      {[...days.entries()].map(([day, list]) => (
        <section className="day" key={day}>
          <h3><time dateTime={day}>{longDate(day === "tbc" ? null : day)}</time></h3>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {list.map((g) => <GigRow key={g.slug} g={g} hideVenue={hideVenue} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}

export function GigListFlat({ gigs, hideVenue }: { gigs: Gig[]; hideVenue?: boolean }) {
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {gigs.map((g) => <GigRow key={g.slug} g={g} hideVenue={hideVenue} showDate />)}
    </ol>
  );
}
