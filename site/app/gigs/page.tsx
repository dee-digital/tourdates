import type { Metadata } from "next";
import { Crumbs, JsonLd } from "@/components/Chrome";
import GigBrowser from "@/components/GigBrowser";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { upcomingGigs } from "@/lib/queries";
import { coverage, liveRegions, regionZones } from "@/lib/regions";
import { todaySydney } from "@/lib/format";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions();
  return {
    title: `Upcoming gigs ${coverage(regions, false)}`,
    description: `Every upcoming live music gig ${coverage(regions)}, by date, with times, entry prices and links to the venue's own listing.`,
    alternates: { canonical: "/gigs" },
  };
}

export default async function GigsPage() {
  const [gigs, regions] = await Promise.all([upcomingGigs({ days: 120 }), liveRegions()]);
  // One region: its own area filters. Several: filter by region instead.
  const zones = regions.length === 1 ? regions[0].zones : regionZones(regions);
  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`Upcoming gigs ${coverage(regions, false)}`, gigs),
        breadcrumbLd([{ name: "Gigs", path: "/gigs" }])]} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Gigs" }]} />
      <header className="intro">
        <h1 className="title">Upcoming gigs {coverage(regions, false)}</h1>
        <p className="lede">Times and prices as each venue lists them. Pick a night or an area to narrow it down.</p>
      </header>
      <GigBrowser gigs={gigs} today={todaySydney()} initialWhen="all" zones={zones} />
    </main>
  );
}
