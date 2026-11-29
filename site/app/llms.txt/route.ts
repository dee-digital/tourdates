import { GENRES } from "@/lib/genres";
import { listAreas, listVenues, totals, upcomingGigs } from "@/lib/queries";
import { REGION_NAME, SITE_URL, entryLabel, longDate, timeRange } from "@/lib/format";

export const revalidate = 3600;

/** A plain-text map of the site for AI assistants (https://llmstxt.org). */
export async function GET() {
  const [t, gigs, venues, areas] = await Promise.all([totals(), upcomingGigs({ days: 14 }), listVenues(), listAreas()]);
  const lines = [
    "# tourdates.info",
    "",
    `> Live music listings for Sydney's ${REGION_NAME}: every upcoming gig at pubs, breweries, RSLs and clubs, ` +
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
    `- [${REGION_NAME}](${SITE_URL}/areas/northern-beaches): gigs across the region`,
    `- [Genres](${SITE_URL}/genres): gigs by genre (${GENRES.map((g) => g.label).join(", ")})`,
    `- [How the listings work](${SITE_URL}/about)`,
    "",
    "## Suburbs",
    ...areas.map((a) => `- [${a.name}](${SITE_URL}/areas/${a.slug}): ${a.upcoming} upcoming gigs`),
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
