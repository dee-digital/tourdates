import type { Metadata } from "next";
import { Crumbs } from "@/components/Chrome";
import ArtistBrowser from "@/components/ArtistBrowser";
import { listArtistsForBrowser } from "@/lib/queries";
import { todaySydney } from "@/lib/format";
import { coverage, liveRegions } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions();
  return {
    title: `Live music artists ${coverage(regions, false)}`,
    description: `Every band, solo act and DJ we've listed ${coverage(regions)}, A to Z, with their next gig or when they last played.`,
    alternates: { canonical: "/artists" },
  };
}

export default async function ArtistsPage() {
  const [artists, regions] = await Promise.all([listArtistsForBrowser(), liveRegions()]);
  const upcoming = artists.filter((a) => a.dates.length > 0).length;
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Artists" }]} />
      <div className="stack">
        <h1 className="title">Live music artists {coverage(regions, false)}</h1>
        <p className="lede">
          {artists.length} bands, solo acts and DJs we&rsquo;ve listed {coverage(regions)}, {upcoming} with gigs coming up.
          Find an act by name, or browse by genre.
        </p>
      </div>
      <ArtistBrowser artists={artists} today={todaySydney()} />
    </main>
  );
}
