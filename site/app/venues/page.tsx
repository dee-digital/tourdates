import type { Metadata } from "next";
import { Crumbs } from "@/components/Chrome";
import { listVenues, mapPins } from "@/lib/queries";
import VenueExplorer from "@/components/VenueExplorer";
import { coverage, liveRegions, regionPath } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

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
      <VenueExplorer
        venues={venues}
        pins={pins}
        regions={regions.map((r) => ({ slug: r.slug, name: r.name, path: regionPath(r) }))}
      />
    </main>
  );
}
