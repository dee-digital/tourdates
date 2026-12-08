import Link from "@/components/Link";
import GigBrowser from "./GigBrowser";
import { JsonLd } from "./Chrome";
import { itemListLd } from "@/lib/jsonld";
import { GENRES } from "@/lib/genres";
import { genreCounts, listAreas, listVenues, mapPins, upcomingGigs } from "@/lib/queries";
import VenueMap from "./VenueMap";
import { type Region, regionPath, suburbPath } from "@/lib/regions";
import { todaySydney } from "@/lib/format";
import { rehearsalStudios } from "@/lib/rehearsal";

/** One region's guide: gig browser plus venues, genres and suburbs. The home page and the region hub both use it. */
export default async function RegionGuide({ region, heading }: { region: Region; heading: React.ReactNode }) {
  const [gigs, venues, areas, genres, pins] = await Promise.all([
    upcomingGigs({ region: region.slug, days: 120 }),
    listVenues({ region: region.slug }),
    listAreas(region.slug),
    genreCounts(region.slug),
    mapPins(region.slug),
  ]);
  const today = todaySydney();
  const week = gigs.filter((g) => g.event_date && g.event_date <= addDays(today, 6));
  return (
    <>
      <JsonLd data={itemListLd(`Gigs ${region.phrase} this week`, week)} />
      {heading}
      <GigBrowser gigs={gigs} today={today} initialWhen="week" showTonight zones={region.zones} mapHref="/venues?view=map" />
      <div className="grid-2">
        <section aria-labelledby="map" className="card stack map-card">
          <h2 id="map" className="h2">Where they are</h2>
          <VenueMap pins={pins} height={400} />
        </section>
        <section aria-labelledby="venues" className="card stack">
          <h2 id="venues" className="h2">Venues with gigs coming up</h2>
          <div className="chips">
            {venues.filter((v) => v.upcoming > 0).map((v) => (
              <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name.split(" (")[0]}<small>{v.upcoming}</small></Link>
            ))}
          </div>
          <Link href={`/venues#${region.slug}`} className="more">All {venues.length} venues {region.phrase}</Link>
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
              <Link key={a.name} className="chip" href={suburbPath(region, a.name)}>{a.name}<small>{a.upcoming}</small></Link>
            ))}
          </div>
          <Link href={regionPath(region)} className="more">Everything {region.phrase}</Link>
          {rehearsalStudios(region.slug).length > 0 && (
            <Link href={`${regionPath(region)}/rehearsal-studios`} className="more">In a band? Where to rehearse {region.phrase}</Link>
          )}
        </section>
      </div>
    </>
  );
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
