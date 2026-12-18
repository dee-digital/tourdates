import type { Artist, Gig, Media, Venue, Member } from "./queries";
import { SITE_URL, clock, entryLabel, isoDateTime, longDate } from "./format";
import { genre } from "./genres";

type Json = Record<string, unknown>;

export function venueAddress(v: Pick<Venue, "address" | "postcode" | "suburb">): Json {
  return {
    "@type": "PostalAddress",
    ...(v.address ? { streetAddress: v.address } : {}),
    addressLocality: v.suburb,
    addressRegion: "NSW",
    ...(v.postcode ? { postalCode: v.postcode } : {}),
    addressCountry: "AU",
  };
}

export function venueLd(v: Venue, events: Gig[] = []): Json {
  const sameAs = [v.website, v.instagram && `https://www.instagram.com/${v.instagram}/`].filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "MusicVenue",
    "@id": `${SITE_URL}/venues/${v.slug}#venue`,
    name: v.name,
    url: `${SITE_URL}/venues/${v.slug}`,
    address: venueAddress(v),
    ...(v.lat && v.lng ? { geo: { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(events.length ? { event: events.slice(0, 20).map((g) => eventLd(g, { compact: true, venue: v })) } : {}),
  };
}

export function artistSameAs(a: Pick<Artist, "instagram" | "website" | "spotify_artist_id" | "youtube_channel_id">): string[] {
  return [
    a.website,
    a.instagram && `https://www.instagram.com/${a.instagram}/`,
    a.spotify_artist_id && `https://open.spotify.com/artist/${a.spotify_artist_id}`,
    a.youtube_channel_id && `https://www.youtube.com/channel/${a.youtube_channel_id}`,
  ].filter(Boolean) as string[];
}

/** One plain sentence of facts we hold, for gigs the venue didn't describe. Also the page's meta description. */
export function gigSentence(g: Pick<Gig, "artists" | "title" | "venue_name" | "suburb" | "event_date" | "start_time" | "is_free" | "entry_text">): string {
  const acts = g.artists.map((a) => a.name).join(", ");
  return [
    `${acts || g.title} plays ${g.venue_name}, ${g.suburb} on ${longDate(g.event_date)}` +
      `${g.start_time ? ` from ${clock(g.start_time)}` : ""}.`,
    entryLabel(g) ? `Entry: ${entryLabel(g)}.` : "",
  ].filter(Boolean).join(" ");
}

export function eventLd(g: Gig, opts: { compact?: boolean; venue?: Venue; performers?: Artist[] } = {}): Json {
  if (!g.event_date) return {};
  const status = g.status === "cancelled" ? "EventCancelled" : "EventScheduled";
  const performers = (opts.performers?.length ? opts.performers : g.artists).map((a) => ({
    "@type": "MusicGroup",
    name: a.name,
    url: `${SITE_URL}/artists/${a.slug}`,
    ...("instagram" in a ? { sameAs: artistSameAs(a as Artist) } : {}),
  }));
  // A gig that's ticketed but hasn't published a price still gets an offer, just without one.
  const offers = g.is_free || g.price_min !== null || g.ticket_url || g.entry_text
    ? {
        "@type": "Offer",
        priceCurrency: "AUD",
        ...(g.is_free ? { price: 0 } : g.price_min !== null ? { price: g.price_min } : {}),
        url: g.ticket_url || `${SITE_URL}/gigs/${g.slug}`,
        availability: "https://schema.org/InStock",
        // We don't know when tickets went on sale, so we use when we first listed the gig.
        validFrom: (g.first_seen_at ?? "").slice(0, 10) || undefined,
      }
    : undefined;
  return {
    ...(opts.compact ? {} : { "@context": "https://schema.org" }),
    "@type": "MusicEvent",
    "@id": `${SITE_URL}/gigs/${g.slug}#event`,
    name: g.title,
    url: `${SITE_URL}/gigs/${g.slug}`,
    startDate: isoDateTime(g.event_date, g.start_time),
    // With no finish time listed, the end is given as the day only: it ends that day, at a time we don't know.
    endDate: g.end_time && g.start_time
      ? isoDateTime(g.end_time < g.start_time ? nextDay(g.event_date) : g.event_date, g.end_time)
      : g.event_date,
    ...(g.doors_time ? { doorTime: isoDateTime(g.event_date, g.doors_time) } : {}),
    eventStatus: `https://schema.org/${status}`,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    image: [`${SITE_URL}/gigs/${g.slug}/card.png`],
    location: {
      "@type": "MusicVenue",
      "@id": `${SITE_URL}/venues/${g.venue_slug}#venue`,
      name: g.venue_name,
      url: `${SITE_URL}/venues/${g.venue_slug}`,
      address: venueAddress(opts.venue ?? { address: null, postcode: null, suburb: g.suburb }),
      ...(opts.venue?.lat && opts.venue?.lng
        ? { geo: { "@type": "GeoCoordinates", latitude: opts.venue.lat, longitude: opts.venue.lng } } : {}),
    },
    // The venue runs the gig unless a listing says otherwise.
    organizer: { "@type": "Organization", name: g.venue_name, url: `${SITE_URL}/venues/${g.venue_slug}` },
    ...(performers.length ? { performer: performers } : {}),
    ...(g.is_free !== null ? { isAccessibleForFree: g.is_free } : {}),
    ...(offers ? { offers } : {}),
    description: g.description ?? g.blurb ?? gigSentence(g),
  };
}

function nextDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function genreNames(a: Artist): string[] {
  const ours = (a.genre_keys ?? []).map((k) => genre(k)?.label).filter((x): x is string => Boolean(x));
  return [...new Set([...ours, ...(a.genres ?? []).slice(0, 3)])];
}

export function artistLd(a: Artist, upcoming: Gig[], media: Media[], members: Member[] = []): Json {
  const sameAs = artistSameAs(a);
  const videos = media.filter((m) => m.kind === "youtube_video").slice(0, 3);
  return {
    "@context": "https://schema.org",
    "@type": "MusicGroup",
    "@id": `${SITE_URL}/artists/${a.slug}#artist`,
    name: a.name,
    url: `${SITE_URL}/artists/${a.slug}`,
    ...(a.bio ? { description: a.bio } : {}),
    ...(genreNames(a).length ? { genre: genreNames(a) } : {}),
    ...(a.hometown ? { foundingLocation: { "@type": "Place", name: a.hometown } } : {}),
    ...(a.profile?.records?.length ? {
      album: a.profile.records.map((r) => ({
        "@type": "MusicAlbum",
        name: r.title,
        ...(r.year ? { datePublished: String(r.year) } : {}),
        ...(r.kind?.startsWith("Mix") ? { albumProductionType: "https://schema.org/DJMixAlbum" } : {}),
      })),
    } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(videos.length ? {
      subjectOf: videos.map((v) => ({
        "@type": "VideoObject",
        name: v.title || `${a.name} on YouTube`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${v.external_id}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${v.external_id}/hqdefault.jpg`,
        ...(v.published_at ? { uploadDate: v.published_at.replace(" ", "T") } : {}),
      })),
    } : {}),
    ...(members.length ? {
      member: members.map((m) => ({
        "@type": "OrganizationRole",
        member: { "@type": "Person", "@id": `${SITE_URL}/musicians/${m.slug}#person`, name: m.name, url: `${SITE_URL}/musicians/${m.slug}` },
        ...(m.role ? { roleName: m.role } : {}),
      })),
    } : {}),
    ...(upcoming.length ? { event: upcoming.slice(0, 20).map((g) => eventLd(g, { compact: true })) } : {}),
  };
}

export function musicianLd(m: { slug: string; name: string; own: { slug: string } | null },
  bands: { slug: string; name: string; role: string | null }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${SITE_URL}/musicians/${m.slug}#person`,
    name: m.name,
    url: `${SITE_URL}/musicians/${m.slug}`,
    jobTitle: "Musician",
    memberOf: bands.map((b) => ({
      "@type": "OrganizationRole",
      memberOf: { "@type": "MusicGroup", "@id": `${SITE_URL}/artists/${b.slug}#artist`, name: b.name, url: `${SITE_URL}/artists/${b.slug}` },
      ...(b.role ? { roleName: b.role } : {}),
    })),
    ...(m.own ? { sameAs: [`${SITE_URL}/artists/${m.own.slug}`] } : {}),
  };
}

export function breadcrumbLd(items: { name: string; path: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem", position: i + 1, name: it.name, item: `${SITE_URL}${it.path}`,
    })),
  };
}

export function itemListLd(name: string, gigs: Gig[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    itemListElement: gigs.slice(0, 50).map((g, i) => ({
      "@type": "ListItem", position: i + 1, url: `${SITE_URL}/gigs/${g.slug}`,
    })),
  };
}

/** The site itself: helps Google tie pages together and show a sitelinks search box. */
export function siteLd(name: string, description: string): Json[] {
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#org`,
    name: "tourdates.info",
    url: SITE_URL,
    description,
  };
  return [org, {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name,
    url: SITE_URL,
    description,
    publisher: { "@id": `${SITE_URL}/#org` },
    inLanguage: "en-AU",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  }];
}
