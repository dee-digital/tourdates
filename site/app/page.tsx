import Link from "next/link";
import { JsonLd, Stat } from "@/components/Chrome";
import { GigsByDay } from "@/components/GigList";
import { itemListLd } from "@/lib/jsonld";
import { listAreas, listVenues, totals, upcomingGigs } from "@/lib/queries";
import { REGION_NAME, shortDate, todaySydney } from "@/lib/format";

export const revalidate = 3600;

export default async function Home() {
  const [week, t, venues, areas] = await Promise.all([
    upcomingGigs({ days: 8 }),
    totals(),
    listVenues(),
    listAreas(),
  ]);
  const today = todaySydney();
  const tonight = week.filter((g) => g.event_date === today);

  return (
    <main className="wrap">
      <JsonLd data={itemListLd(`Gigs on the ${REGION_NAME} this week`, week)} />
      <section className="hero">
        <div className="copy">
          <p className="kicker accent">{REGION_NAME}, Sydney</p>
          <h1 className="display">Every gig on <b>the beaches</b>.</h1>
          <p className="lede">
            Pubs, breweries, RSLs and clubs from Manly to Avalon. We read every venue&apos;s own listings,
            ticketing pages and Instagram every week, so the small free gigs are here as well as the big shows.
          </p>
          <div className="actions">
            <Link className="btn" href="/gigs">All upcoming gigs</Link>
            <Link className="btn ghost" href="/venues">Browse venues</Link>
          </div>
        </div>
        <Link className="next-card" href={tonight[0] ? `/gigs/${tonight[0].slug}` : "/gigs"}>
          <span className="kicker">Tonight</span>
          <span className="big">{tonight.length ? `${tonight.length} gig${tonight.length > 1 ? "s" : ""}` : shortDate(today)}</span>
          <span className="muted">
            {tonight.length
              ? tonight.slice(0, 3).map((g) => `${g.title} at ${g.venue_name}`).join(" · ")
              : "Nothing listed tonight yet. See what's on this week."}
          </span>
        </Link>
      </section>

      {t && (
        <section aria-labelledby="nums" className="stack">
          <h2 id="nums" className="sr">The listings in numbers</h2>
          <div className="stats">
            <Stat value={t.gigs} label="Upcoming gigs listed" accent />
            <Stat value={t.venues} label="Venues with gigs coming up" />
            <Stat value={t.acts} label="Acts playing" />
            <Stat value={t.sources} label="Sources checked weekly" />
          </div>
        </section>
      )}

      <section aria-labelledby="week" className="card stack">
        <div className="stack" style={{ gap: 4 }}>
          <h2 id="week" className="h2">This week</h2>
          <p className="src">Gigs marked &ldquo;details to be confirmed&rdquo; come from one source we couldn&apos;t double-check yet.</p>
        </div>
        <GigsByDay gigs={week} empty="No gigs found for the next week yet." />
        <Link href="/gigs" style={{ fontWeight: 600 }}>See every upcoming gig</Link>
      </section>

      <div className="grid-2">
        <section aria-labelledby="venues" className="card stack">
          <h2 id="venues" className="h2">Venues</h2>
          <div className="chips">
            {venues.filter((v) => v.upcoming > 0).map((v) => (
              <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name}<small>{v.upcoming}</small></Link>
            ))}
          </div>
          <Link href="/venues" style={{ fontWeight: 600 }}>All {venues.length} venues</Link>
        </section>
        <section aria-labelledby="areas" className="card stack">
          <h2 id="areas" className="h2">Suburbs</h2>
          <div className="chips">
            {areas.map((a) => (
              <Link key={a.slug} className="chip" href={`/areas/${a.slug}`}>{a.name}<small>{a.upcoming}</small></Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
