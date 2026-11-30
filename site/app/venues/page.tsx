import type { Metadata } from "next";
import Link from "next/link";
import { Crumbs } from "@/components/Chrome";
import { listVenues, mapPins } from "@/lib/queries";
import VenueMap from "@/components/VenueMap";
import { coverage, liveRegions, regionPath } from "@/lib/regions";
import { shortDate } from "@/lib/format";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions();
  return {
    title: `Live music venues ${coverage(regions, false)}`,
    description: `Pubs, breweries, RSLs and clubs with live music ${coverage(regions)}, and what's on at each.`,
    alternates: { canonical: "/venues" },
  };
}

export default async function VenuesPage() {
  const [venues, regions, pins] = await Promise.all([listVenues(), liveRegions(), mapPins()]);
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Venues" }]} />
      <div className="stack">
        <h1 className="title">Live music venues {coverage(regions, false)}</h1>
        <p className="lede">{venues.length} venues{regions.length === 1 && regions[0].tagline ? `, ${regions[0].tagline}` : ""}.</p>
      </div>
      <VenueMap pins={pins} height={460}
        title="Every venue we track. Orange has gigs coming up, grey doesn\u2019t list any online. A number is how many venues are grouped there \u2014 zoom in to split them." />
      {regions.map((r) => {
        const list = venues.filter((v) => v.region_slug === r.slug);
        return (
          <section key={r.slug} id={r.slug} className="card stack" style={{ marginTop: 24 }}>
            {regions.length > 1 && <h2 className="h2"><Link href={regionPath(r)}>{r.name}</Link></h2>}
            <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {list.map((v) => (
                <li key={v.slug} className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <span className="what">
                    <Link className="t" href={`/venues/${v.slug}`}>{v.name}</Link>
                    <span className="where">{v.suburb}</span>
                  </span>
                  <span className="entry">
                    {v.upcoming ? `${v.upcoming} upcoming · next ${shortDate(v.next_date)}` : "No lineups online"}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </main>
  );
}
