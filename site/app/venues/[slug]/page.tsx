import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound, permanentRedirect } from "next/navigation";
import { regionPath, suburbPath } from "@/lib/regions";
import VenueMapCard from "@/components/VenueMapCard";
import { Crumbs, JsonLd, Stat } from "@/components/Chrome";
import { GigListFlat, GigsByDay } from "@/components/GigList";
import { breadcrumbLd, venueLd } from "@/lib/jsonld";
import { getVenue, listVenues, pastGigs, upcomingGigs } from "@/lib/queries";
import { clock, hostOf, longDate, shortDate } from "@/lib/format";
import { mapsUrl } from "@/lib/gigview";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await listVenues()).map((v) => ({ slug: v.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ slug: string }> };

// Venues merged into another one: the old page redirects to the venue that replaced it.
const MERGED: Record<string, string> = {
  "manly-wharf-hotel": "felons-manly", // Wharf Bar became Felons Manly in Oct 2024
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const data = await getVenue(slug);
  if (!data) return {};
  const { venue, stats } = data;
  return {
    title: `${venue.name} gigs and live music, ${venue.suburb}`,
    description: `What's on at ${venue.name}, ${venue.suburb}: ${stats.next30} gig${stats.next30 === 1 ? "" : "s"} in the next 30 days` +
      `${stats.free_share !== null ? `, ${stats.free_share}% free entry` : ""}. Times, lineups and entry, checked weekly.`,
    alternates: { canonical: `/venues/${venue.slug}` },
    robots: venue.region_status === "live" ? undefined : { index: false, follow: true },
  };
}

export default async function VenuePage({ params }: Props) {
  const slug = (await params).slug;
  if (MERGED[slug]) permanentRedirect(`/venues/${MERGED[slug]}`);
  const data = await getVenue(slug);
  if (!data) notFound();
  const { venue, stats, regulars, sources } = data;
  const [gigs, recent] = await Promise.all([upcomingGigs({ venue: slug }), pastGigs({ venue: slug, limit: 8 })]);
  const ownPage = sources.find((s) => s.kind === "venue_page" || s.kind === "ticketing");
  const maxNight = Math.max(1, ...stats.nights.map((n) => n.n));
  const next = gigs[0];
  const region = { city_slug: venue.city_slug, slug: venue.region_slug };

  return (
    <main className="wrap">
      <JsonLd data={[venueLd(venue, gigs),
        breadcrumbLd([{ name: venue.region_name, path: regionPath(region) },
          { name: venue.suburb, path: suburbPath(region, venue.suburb) }, { name: venue.name, path: `/venues/${venue.slug}` }])]} />
      <Crumbs items={[{ name: venue.region_name, path: regionPath(region) },
        { name: venue.suburb, path: suburbPath(region, venue.suburb) }, { name: venue.name }]} />

      {venue.status === "possibly_closed" && (
        <p className="notice">We haven&apos;t found any gigs here for a while and the venue&apos;s listings aren&apos;t loading. It may have stopped live music.</p>
      )}

      <section className="hero">
        <div className="copy">
          <p className="kicker accent">Live music venue · {venue.suburb}</p>
          <h1 className="display">{venue.name}</h1>
          {venue.address && (
            <p className="venue-address">{[venue.address, venue.suburb, `NSW ${venue.postcode ?? ""}`.trim()].join(", ")}</p>
          )}
          <p className="lede">
            {gigs.length
              ? `${gigs.length} upcoming gig${gigs.length === 1 ? "" : "s"} listed.`
              : recent.length
                ? "No new dates posted yet. We check the venue's listings every week."
                : "No gigs listed yet. We check the venue's listings every week."}{" "}
            {stats.usual_start ? `Music usually starts around ${clock(stats.usual_start)}.` : ""}
          </p>
          <div className="actions">
            <a className="btn" href={mapsUrl(venue.name, venue.suburb)} target="_blank" rel="noopener">Directions</a>
            {venue.website && <a className="btn ghost" href={venue.website} target="_blank" rel="noopener">Venue website</a>}
            {venue.instagram && <a className="btn ghost" href={`https://www.instagram.com/${venue.instagram}/`} target="_blank" rel="noopener">@{venue.instagram}</a>}
          </div>
        </div>
        {next && (
          <Link className="next-card" href={`/gigs/${next.slug}`}>
            <span className="kicker">Next up</span>
            <span className="big">{shortDate(next.event_date)}</span>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{next.title}</span>
            <span className="muted">{next.start_time ? clock(next.start_time) : "Time not listed"}{next.is_free ? " · Free" : next.entry_text ? ` · ${next.entry_text}` : ""}</span>
          </Link>
        )}
      </section>

      {stats.tracked >= 3 && (
      <section aria-labelledby="nums" className="stack">
        <h2 id="nums" className="sr">{venue.name} by the numbers</h2>
        <div className="stats">
          {stats.next30 > 0 || gigs.length > 0
            ? <Stat value={stats.next30} label="Gigs in the next 30 days" accent />
            : <Stat value={stats.tracked} label="Gigs we've found here" accent />}
          <Stat value={stats.acts} label="Different acts listed" />
          {stats.tracked >= 3 && stats.free_share !== null && <Stat value={`${stats.free_share}%`} label="Free entry" />}
          {stats.usual_start && <Stat value={clock(stats.usual_start)} label="Usual start time" />}
        </div>
        <p className="src">Worked out from {stats.tracked} gigs we&apos;ve found here.</p>
      </section>
      )}

      <div className="grid-2">
        <section aria-labelledby="on" className="card stack">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="on" className="h2">What&apos;s on</h2>
            <p className="src">From the sources below, checked weekly</p>
          </div>
          {gigs.length ? <GigsByDay gigs={gigs} hideVenue /> : (
            <p className="src">
              Nothing posted for the coming weeks yet.{" "}
              {ownPage
                ? <>{venue.name.split(" (")[0]} puts its program on <a href={ownPage.url} target="_blank" rel="nofollow noopener">{hostOf(ownPage.url)}</a>; new dates show up here after our weekly check.</>
                : "New dates show up here after our weekly check."}
            </p>
          )}
          {recent.length > 0 && (
            <div className="stack" style={{ gap: 4, marginTop: 12 }}>
              <h3 className="h3">Recently</h3>
              <GigListFlat gigs={recent} hideVenue />
            </div>
          )}
        </section>
        <div className="stack" style={{ gap: 24 }}>
          <VenueMapCard venue={venue} />
          {stats.nights.length > 0 && (
            <section aria-labelledby="nights" className="card stack">
              <h2 id="nights" className="h2">Busiest nights</h2>
              <div className="bars" role="img" aria-label={stats.nights.map((n) => `${n.day}: ${n.n}`).join(", ")}>
                {stats.nights.map((n) => (
                  <div key={n.day}><i style={{ height: `${(n.n / maxNight) * 80}%` }} /><span>{n.day}</span></div>
                ))}
              </div>
            </section>
          )}
          {regulars.length > 0 && (
            <section aria-labelledby="regs" className="card stack">
              <h2 id="regs" className="h2">Regulars</h2>
              <div className="chips">
                {regulars.map((a) => <Link key={a.slug} className="chip" href={`/artists/${a.slug}`}>{a.name}<small>{a.gigs}</small></Link>)}
              </div>
            </section>
          )}
        </div>
      </div>

      <section aria-labelledby="src" className="card stack">
        <h2 id="src" className="h2">Where we get these listings</h2>
        {sources.length ? (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 15 }}>
            {sources.map((s) => (
              <li key={s.url}>
                {s.kind === "instagram"
                  ? <a href={`https://www.instagram.com/${s.url}/`} target="_blank" rel="nofollow noopener">Instagram @{s.url}</a>
                  : <a href={s.url} target="_blank" rel="nofollow noopener">{hostOf(s.url)}</a>}
                {s.last_ok_at ? <span className="src"> · checked {longDate(s.last_ok_at.slice(0, 10))}</span> : null}
              </li>
            ))}
          </ul>
        ) : <p className="src">This venue doesn&apos;t publish its lineups online yet.</p>}
      </section>
    </main>
  );
}
