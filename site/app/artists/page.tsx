import type { Metadata } from "next";
import { Crumbs } from "@/components/Chrome";
import ArtistBrowser from "@/components/ArtistBrowser";
import { listArtistsForBrowser } from "@/lib/queries";
import { todaySydney } from "@/lib/format";
import { coverage, liveRegions, regionZones } from "@/lib/regions";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions();
  return {
    title: `Artists with gigs ${coverage(regions, false)}`,
    description: `Bands, solo acts and DJs with upcoming gigs ${coverage(regions)}, and when they're playing next.`,
    alternates: { canonical: "/artists" },
  };
}

export default async function ArtistsPage() {
  const [all, regions] = await Promise.all([listArtistsForBrowser(), liveRegions()]);
  const artists = all.filter((a) => a.dates.length > 0);
  // Acts with nothing coming up stay linked (their pages still exist), latest first, below the main list.
  const recent = all.filter((a) => a.dates.length === 0 && a.last_date)
    .sort((x, y) => (y.last_date ?? "").localeCompare(x.last_date ?? "") || x.name.localeCompare(y.name));
  // One region: its own area filters. Several: filter by region instead.
  const zones = regions.length === 1 ? regions[0].zones : regionZones(regions);
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Artists" }]} />
      <div className="stack">
        <h1 className="title">Artists with gigs {coverage(regions, false)}</h1>
        <p className="lede">{artists.length} acts with gigs coming up. Narrow it down by genre, area or when they&rsquo;re playing.</p>
      </div>
      <ArtistBrowser artists={artists} recent={recent} zones={zones} today={todaySydney()} />
    </main>
  );
}
