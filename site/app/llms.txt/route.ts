import { GENRES } from "@/lib/genres";
import { listAreas, listVenues, totals, upcomingGigs } from "@/lib/queries";
import { SITE_URL, entryLabel, longDate, timeRange } from "@/lib/format";
import { coverage, liveRegions, regionPath, suburbPath } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

/** A plain-text map of the site for AI assistants (https://llmstxt.org). */
export async function GET() {
  const [t, gigs, venues, areas, regions] = await Promise.all([
    totals(), upcomingGigs({ days: 14 }), listVenues(), listAreas(), liveRegions()]);
  const lines = [
    "# tourdates.info",
    "",
    `> Live music listings ${coverage(regions)}: every upcoming gig at pubs, breweries, RSLs and clubs, ` +
      "compiled automatically every week from venue websites, ticketing pages and official Instagram accounts. " +
      "Each gig page links to its sources and shows when it was last checked.",
    "",
    t ? `Currently listing ${t.gigs} upcoming gigs at ${t.venues} venues by ${t.acts} acts. Last checked ${t.last_checked ? longDate(t.last_checked) : "recently"}.` : "",
    "Gigs marked \"details to be confirmed\" were found in one source and not yet double-checked.",
    "",
    "## Main pages",
    `- [All upcoming gigs](${SITE_URL}/gigs): by date, with times and entry`,
    `- [Venues](${SITE_URL}/venues): every live music venue and what's on`,
    `- [Artists](${SITE_URL}/artists): acts with upcoming gigs, their tour dates, websites and official channels`,
    ...regions.map((r) => `- [${r.name}](${SITE_URL}${regionPath(r)}): gigs across the region${r.tagline ? ` (${r.tagline})` : ""}`),
    `- [Genres](${SITE_URL}/genres): gigs by genre (${GENRES.map((g) => g.label).join(", ")})`,
    `- [How the listings work](${SITE_URL}/about)`,
    "",
    "## Suburbs",
    ...areas.map((a) => `- [${a.name}](${SITE_URL}${suburbPath({ city_slug: a.city_slug, slug: a.region_slug }, a.name)}): ${a.upcoming} upcoming gigs`),
    "",
    "## Venues",
    ...venues.filter((v) => v.upcoming).map((v) => `- [${v.name}, ${v.suburb}](${SITE_URL}/venues/${v.slug}): ${v.upcoming} upcoming gigs`),
    "",
    "## Gigs in the next two weeks",
    ...gigs.map((g) => {
      const bits = [timeRange(g.start_time, g.end_time), entryLabel(g)].filter(Boolean).join(", ");
      return `- [${g.title}](${SITE_URL}/gigs/${g.slug}): ${longDate(g.event_date)}, ${g.venue_name}, ${g.suburb}${bits ? ` (${bits})` : ""}`;
    }),
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
