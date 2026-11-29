import Link from "next/link";
import { JsonLd } from "@/components/Chrome";
import GigBrowser from "@/components/GigBrowser";
import { itemListLd } from "@/lib/jsonld";
import { genreCounts, listAreas, listVenues, upcomingGigs } from "@/lib/queries";
import { GENRES } from "@/lib/genres";
import { REGION_NAME, todaySydney } from "@/lib/format";

export const revalidate = 3600;

export default async function Home() {
  const [gigs, venues, areas, genres] = await Promise.all([upcomingGigs({ days: 120 }), listVenues(), listAreas(), genreCounts()]);
  const today = todaySydney();
  const week = gigs.filter((g) => g.event_date && g.event_date <= addDays(today, 6));

  return (
    <main className="wrap home">
      <JsonLd data={itemListLd(`Gigs on the ${REGION_NAME} this week`, week)} />
      <header className="intro">
        <h1 className="display">What&apos;s on <b>the beaches</b></h1>
        <p className="lede">
          Every gig from Manly to Palm Beach: pubs, breweries, RSLs and clubs, checked against the venues&apos; own
          listings every week. Most of them are free.
        </p>
      </header>

      <GigBrowser gigs={gigs} today={today} initialWhen="week" showTonight />

      <div className="grid-2">
        <section aria-labelledby="venues" className="card stack">
          <h2 id="venues" className="h2">Venues with gigs coming up</h2>
          <div className="chips">
            {venues.filter((v) => v.upcoming > 0).map((v) => (
              <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name.split(" (")[0]}<small>{v.upcoming}</small></Link>
            ))}
          </div>
          <Link href="/venues" className="more">All {venues.length} venues</Link>
        </section>
        <section aria-labelledby="genres" className="card stack">
          <h2 id="genres" className="h2">By genre</h2>
          <div className="chips">
            {GENRES.filter((g) => (genres[g.key] ?? 0) > 0).map((g) => (
              <Link key={g.key} className="chip" href={`/genres/${g.slug}`}>{g.label}<small>{genres[g.key]}</small></Link>
            ))}
          </div>
          <Link href="/genres" className="more">All genres</Link>
        </section>
        <section aria-labelledby="areas" className="card stack">
          <h2 id="areas" className="h2">By suburb</h2>
          <div className="chips">
            {areas.filter((a) => a.upcoming > 0).map((a) => (
              <Link key={a.slug} className="chip" href={`/areas/${a.slug}`}>{a.name}<small>{a.upcoming}</small></Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
