import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigListFlat } from "@/components/GigList";
import { SpotifyArtist, YouTubeLite } from "@/components/Embeds";
import GigActions from "@/components/GigActions";
import VenueMapCard from "@/components/VenueMapCard";
import { headline, mapsUrl } from "@/lib/gigview";
import { breadcrumbLd, eventLd } from "@/lib/jsonld";
import { getArtist, getGig, upcomingGigs } from "@/lib/queries";
import { SITE_URL, clock, entryLabel, hostOf, longDate, shortDate, timeRange, todaySydney } from "@/lib/format";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await upcomingGigs({ days: 14, limit: 200 })).map((g) => ({ slug: g.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await getGig((await params).slug);
  if (!g) return {};
  const when = shortDate(g.event_date);
  const acts = g.artists.map((a) => a.name).join(", ");
  return {
    title: `${g.title} at ${g.venue_name}, ${when}`,
    description: [
      `${acts || g.title} plays ${g.venue_name}, ${g.suburb} on ${longDate(g.event_date)}` +
        `${g.start_time ? ` from ${clock(g.start_time)}` : ""}.`,
      entryLabel(g) ? `Entry: ${entryLabel(g)}.` : "",
    ].filter(Boolean).join(" "),
    alternates: { canonical: `/gigs/${g.slug}` },
    openGraph: { images: [{ url: `/gigs/${g.slug}/card.png`, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" },
    robots: g.status !== "scheduled" || g.region_status !== "live" ? { index: false, follow: true } : undefined,
  };
}

const KIND_LABEL: Record<string, string> = {
  venue_page: "Venue website", ticketing: "Ticketing page", instagram: "Instagram",
  aggregator: "Gig listing", email: "Venue email",
};

export default async function GigPage({ params }: Props) {
  const g = await getGig((await params).slug);
  if (!g) notFound();
  const details = (await Promise.all(g.artists.map((a) => getArtist(a.slug)))).filter(Boolean);
  const more = (await upcomingGigs({ venue: g.venue_slug, limit: 7 })).filter((x) => x.slug !== g.slug).slice(0, 6);
  const past = g.event_date !== null && g.event_date < todaySydney();
  const time = timeRange(g.start_time, g.end_time);

  const sourcesCard = (
      <section aria-labelledby="where" className="card stack">
        <div className="stack" style={{ gap: 4 }}>
          <h2 id="where" className="h2">Where this listing comes from</h2>
          <p className="src">Last checked {longDate(g.last_checked_at.slice(0, 10))}. First seen {longDate(g.first_seen_at.slice(0, 10))}.</p>
        </div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 15 }}>
          {g.sources.map((s) => (
            <li key={s.url}>
              {KIND_LABEL[s.kind] ?? s.kind}: <a href={s.url} target="_blank" rel="nofollow noopener">{hostOf(s.url)}</a>
            </li>
          ))}
        </ul>
        <details className="report">
          <summary>Something wrong with this listing?</summary>
          <form method="post" action="/api/report">
            <input type="hidden" name="gig" value={g.slug} />
            <label className="sr" htmlFor="msg">What&apos;s wrong?</label>
            <textarea id="msg" name="message" maxLength={500} placeholder="e.g. it's been cancelled, or the time is wrong" />
            <button className="btn dark" type="submit">Send</button>
            <p className="src">We recheck the venue&apos;s listing at the next weekly check.</p>
          </form>
        </details>
      </section>
  );
  return (
    <main className="wrap">
      <JsonLd data={[
        eventLd(g, { venue: g.venue, performers: details.map((d) => d!.artist) }),
        breadcrumbLd([{ name: g.region_name, path: `/${g.city_slug}/${g.region_slug}` },
          { name: g.venue_name, path: `/venues/${g.venue_slug}` }, { name: g.title, path: `/gigs/${g.slug}` }]),
      ]} />
      <Crumbs items={[{ name: g.region_name, path: `/${g.city_slug}/${g.region_slug}` }, { name: g.venue_name, path: `/venues/${g.venue_slug}` }, { name: g.title }]} />

      {g.status === "removed" && (
        <p className="notice gone">This gig has been taken off {g.venue_name}&apos;s listings, so it may have been cancelled or moved. Check with the venue.</p>
      )}
      {g.status === "cancelled" && <p className="notice gone">This gig has been cancelled.</p>}
      {g.publish_state === "tbc" && g.status === "scheduled" && (
        <p className="notice">We&apos;ve found this gig on one site so far and couldn&apos;t double-check it yet, so it&apos;s worth confirming with the venue before you go. We check again every week.</p>
      )}
      {past && g.status === "scheduled" && <p className="notice">This gig has already happened.</p>}

      <section className="hero">
        <div className="copy">
          <p className="kicker accent">{longDate(g.event_date)}</p>
          <h1 className="title">{g.title}</h1>
          {g.artists.length > 0 && (
            <p className="lede">
              {g.artists.map((a, i) => (
                <span key={a.slug}>{i > 0 && (i === g.artists.length - 1 ? " and " : ", ")}<Link href={`/artists/${a.slug}`}>{a.name}</Link></span>
              ))}{" "}
              at <Link href={`/venues/${g.venue_slug}`}>{g.venue_name}</Link>, {g.suburb}
            </p>
          )}
          {g.description && <p className="lede">{g.description}</p>}
          <div className="actions">
            {g.ticket_url && <a className="btn" href={g.ticket_url} target="_blank" rel="nofollow noopener">Tickets</a>}
            {g.sources[0] && <a className="btn ghost" href={g.sources[0].url} target="_blank" rel="nofollow noopener">See the original listing</a>}
          </div>
          {!past && g.status === "scheduled" && (
            <GigActions
              url={`${SITE_URL}/gigs/${g.slug}`}
              title={`${headline(g).main} at ${g.venue_name}`}
              text={`${headline(g).main} at ${g.venue_name}, ${shortDate(g.event_date)}${g.start_time ? ` ${clock(g.start_time)}` : ""}`}
              mapsUrl={mapsUrl(g.venue_name, g.suburb)}
              gig={{ slug: g.slug, title: g.title, event_date: g.event_date, start_time: g.start_time,
                end_time: g.end_time, venue_name: g.venue_name, suburb: g.suburb, entry_text: g.entry_text,
                is_free: g.is_free, artists: g.artists }}
            />
          )}
        </div>
        <div className="next-card" style={{ cursor: "default" }}>
          <span className="kicker">When and where</span>
          <span className="big">{shortDate(g.event_date)}</span>
          <span style={{ fontSize: 18, fontWeight: 600 }}>{g.venue_name}, {g.suburb}</span>
          <span className="muted">{time || "Time not listed yet"}{g.doors_time ? ` · doors ${clock(g.doors_time)}` : ""}</span>
          <span className="muted">Entry: {entryLabel(g) || "not listed yet"}</span>
        </div>
      </section>

      <div className={g.venue.lat !== null && g.venue.lng !== null ? "grid-2" : undefined}>
        <section aria-labelledby="facts" className="card stack">
          <h2 id="facts" className="h2">The details</h2>
          <dl className="facts">
            <dt>Date</dt><dd><time dateTime={g.event_date ?? undefined}>{longDate(g.event_date)}</time></dd>
            <dt>Time</dt><dd>{time || "Not listed yet"}</dd>
            {g.doors_time && (<><dt>Doors</dt><dd>{clock(g.doors_time)}</dd></>)}
            <dt>Entry</dt><dd>{entryLabel(g) || "Not listed yet"}</dd>
            <dt>Venue</dt><dd><Link href={`/venues/${g.venue_slug}`}>{g.venue_name}</Link>, {g.suburb} NSW</dd>
            {g.venue.address && (<><dt>Address</dt><dd>
              {[g.venue.address, g.suburb, `NSW ${g.venue.postcode ?? ""}`.trim()].join(", ")}
              {" · "}<a href={mapsUrl(g.venue_name, g.suburb)} target="_blank" rel="noopener">Directions</a>
            </dd></>)}
            <dt>Lineup</dt>
            <dd>{g.artists.length ? g.artists.map((a) => a.name).join(", ") : "Not named yet"}</dd>
          </dl>
        </section>
        <VenueMapCard venue={g.venue} />
      </div>

      {details.map((d) => {
        const { artist, media } = d!;
        const video = media.find((m) => m.kind === "youtube_video");
        if (!video && !artist.spotify_artist_id && !artist.bio) return null;
        return (
          <section key={artist.slug} aria-labelledby={`a-${artist.slug}`} className="card stack">
            <h2 id={`a-${artist.slug}`} className="h2">About {artist.name}</h2>
            {artist.bio && <p className="lede" style={{ fontSize: 16 }}>{artist.bio}</p>}
            <div className="grid-2">
              {video && <YouTubeLite id={video.external_id} title={video.title ?? artist.name} />}
              {artist.spotify_artist_id && <SpotifyArtist id={artist.spotify_artist_id} name={artist.name} />}
            </div>
            <Link href={`/artists/${artist.slug}`} style={{ fontWeight: 600 }}>More on {artist.name}, and their other dates</Link>
          </section>
        );
      })}

      {more.length > 0 && (
        <section aria-labelledby="more" className="card stack">
          <h2 id="more" className="h2">Also coming up at {g.venue_name}</h2>
          <GigListFlat gigs={more} hideVenue />
        </section>
      )}

      {sourcesCard}
    </main>
  );
}
