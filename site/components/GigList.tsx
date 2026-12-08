import Link from "@/components/Link";
import { genre } from "@/lib/genres";
import AddToCalendar from "./AddToCalendar";
import type { Gig } from "@/lib/queries";
import { longDate, shortDate, timeRange, todaySydney } from "@/lib/format";
import { headline, shortBlurb, shortEntry } from "@/lib/gigview";

/** One gig: who's playing first, then what kind of act, then where. Real links throughout for crawlers. */
function genreLine(keys: string[]): string {
  return keys.slice(0, 3).map((k) => genre(k)?.short).filter(Boolean).join(", ");
}

export function GigRow({ g, hideVenue, showDate }: { g: Gig; hideVenue?: boolean; showDate?: boolean }) {
  const { main, sub } = headline(g);
  const blurb = shortBlurb(g.blurb);
  const time = timeRange(g.start_time, g.end_time);
  const entry = shortEntry(g);
  const upcoming = !!g.event_date && g.event_date >= todaySydney() && g.status === "scheduled";
  return (
    <li className="gig-row">
      <span className={`when${!showDate && !time ? " unknown" : ""}`}>
        {showDate ? shortDate(g.event_date) : time || "Time not listed"}
      </span>
      <span className="what">
        <Link className="t" href={`/gigs/${g.slug}`}>{main}</Link>
        {sub && <span className="sub">{sub}</span>}
        {blurb && <span className="blurb">{blurb}</span>}
        {!hideVenue && (
          <span className="where">
            <Link href={`/venues/${g.venue_slug}`}>{g.venue_name.split(" (")[0]}</Link>
            <b>{g.suburb}</b>
            {showDate && time ? <span> · {time}</span> : null}
            {g.genres?.length ? <span className="genre"> · {genreLine(g.genres)}</span> : null}
          </span>
        )}
        {g.publish_state === "tbc" && (
          <span className="onesource" title="We found this gig in one place and couldn't double-check it yet">
            Found on one site so far · worth checking before you go
          </span>
        )}
      </span>
      <span className="entry">
        {entry && <span className="price">{entry}</span>}
        {upcoming && g.ticket_url && (
          <a className="tix" href={g.ticket_url} target="_blank" rel="nofollow noopener">Get Tickets</a>
        )}
        {upcoming && <AddToCalendar g={g} compact />}
      </span>
    </li>
  );
}

export function groupByDay(gigs: Gig[]): [string, Gig[]][] {
  const days = new Map<string, Gig[]>();
  for (const g of gigs) {
    const key = g.event_date ?? "tbc";
    days.set(key, [...(days.get(key) ?? []), g]);
  }
  return [...days.entries()];
}

export function GigsByDay({ gigs, hideVenue, empty }: { gigs: Gig[]; hideVenue?: boolean; empty?: string }) {
  if (!gigs.length) return <p className="src">{empty ?? "No upcoming gigs found yet."}</p>;
  return (
    <div className="days">
      {groupByDay(gigs).map(([day, list]) => (
        <section className="day" key={day}>
          <h3><time dateTime={day}>{longDate(day === "tbc" ? null : day)}</time></h3>
          <ol>{list.map((g) => <GigRow key={g.slug} g={g} hideVenue={hideVenue} />)}</ol>
        </section>
      ))}
    </div>
  );
}

export function GigListFlat({ gigs, hideVenue }: { gigs: Gig[]; hideVenue?: boolean }) {
  return <ol className="flat">{gigs.map((g) => <GigRow key={g.slug} g={g} hideVenue={hideVenue} showDate />)}</ol>;
}
