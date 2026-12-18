import { cache } from "react";
import { one, query } from "./db";

const TODAY = "(now() AT TIME ZONE 'Australia/Sydney')::date";
/** Gigs the pipeline is confident enough to show. Held gigs never reach the site. */
const VISIBLE = "e.status = 'scheduled' AND e.publish_state IN ('published','tbc')";
/** Regions that are launched. Building regions are crawled but stay off lists until they're ready. */
const LIVE_REGIONS = "(SELECT id FROM regions WHERE status = 'live')";
const LIVE_V = `v.status <> 'hidden' AND v.region_id IN ${LIVE_REGIONS}`;
const LIVE_E = `e.venue_id IN (SELECT id FROM venues WHERE status <> 'hidden' AND region_id IN ${LIVE_REGIONS})`;

export type ArtistRef = { slug: string; name: string };

export type Gig = {
  slug: string;
  title: string;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  doors_time: string | null;
  entry_text: string | null;
  is_free: boolean | null;
  price_min: number | null;
  ticket_url: string | null;
  description: string | null;
  publish_state: "published" | "tbc" | "held";
  status: "scheduled" | "cancelled" | "removed";
  venue_slug: string;
  venue_name: string;
  suburb: string;
  last_checked_at: string;
  updated_at: string;
  first_seen_at: string;
  blurb: string | null;
  source_count: number;
  artists: ArtistRef[];
  /** Genre keys of everyone on the bill, headliner's first. */
  genres: string[];
  region_slug: string;
  region_name: string;
  city_slug: string;
  region_status: string;
};

const GIG_SELECT = `
  SELECT e.slug, e.title, e.event_date, e.start_time, e.end_time, e.doors_time, e.entry_text,
         e.is_free, e.price_min, e.ticket_url, e.description, e.publish_state, e.status,
         -- Sydney wall-clock time, so the dates shown ("Last checked …") are the local day, not UTC's.
         (e.last_checked_at AT TIME ZONE 'Australia/Sydney')::text AS last_checked_at, e.updated_at,
         (e.first_seen_at AT TIME ZONE 'Australia/Sydney')::text AS first_seen_at,
         v.slug AS venue_slug, v.name AS venue_name, v.suburb,
         r.slug AS region_slug, r.name AS region_name, r.city_slug, r.status AS region_status,
         -- A gig row falls back to the act's bio, but only one that actually describes them.
         -- A 'site' bio is built from the gig list itself, so using it here would just say
         -- "we've listed them once, at <this venue>" under the gig it was derived from.
         COALESCE(e.description, (SELECT a.bio FROM event_artists ea JOIN artists a ON a.id = ea.artist_id
                                  WHERE ea.event_id = e.id AND a.bio IS NOT NULL
                                    AND a.bio_basis IN ('web', 'venue')
                                  ORDER BY ea.billing_order LIMIT 1)) AS blurb,
         (SELECT count(DISTINCT s.source_id)::int FROM sightings s WHERE s.event_id = e.id) AS source_count,
         COALESCE((SELECT json_agg(json_build_object('slug', a.slug, 'name', a.name) ORDER BY ea.billing_order)
                   FROM event_artists ea JOIN artists a ON a.id = ea.artist_id
                   WHERE ea.event_id = e.id), '[]') AS artists,
         COALESCE((SELECT array_agg(k ORDER BY first_seen) FROM (
                     SELECT u.k, min(ea.billing_order * 10 + u.n) AS first_seen
                     FROM event_artists ea JOIN artists a ON a.id = ea.artist_id,
                          unnest(a.genre_keys) WITH ORDINALITY AS u(k, n)
                     WHERE ea.event_id = e.id GROUP BY u.k) g), '{}') AS genres
  FROM events e JOIN venues v ON v.id = e.venue_id LEFT JOIN regions r ON r.id = v.region_id`;

async function upcomingGigsUncached(opts: {
  venue?: string; artist?: string; musician?: string; suburb?: string; genre?: string; region?: string; days?: number; limit?: number;
} = {}): Promise<Gig[]> {
  const where = [VISIBLE, `e.event_date >= ${TODAY}`, "v.status <> 'hidden'"];
  const params: unknown[] = [];
  // A region's own pages show its gigs even while it's being built; everything else shows live regions only.
  if (opts.region) { params.push(opts.region); where.push(`r.slug = $${params.length}`); }
  else if (!opts.venue) where.push(LIVE_V);
  if (opts.venue) { params.push(opts.venue); where.push(`v.slug = $${params.length}`); }
  if (opts.suburb) { params.push(opts.suburb); where.push(`lower(v.suburb) = lower($${params.length})`); }
  if (opts.artist) {
    params.push(opts.artist);
    where.push(`e.id IN (SELECT ea.event_id FROM event_artists ea JOIN artists a ON a.id = ea.artist_id
                WHERE a.slug = $${params.length})`);
  }
  if (opts.musician) { // every band they're in, plus gigs under their own name
    params.push(opts.musician);
    where.push(`e.id IN (SELECT ea.event_id FROM event_artists ea JOIN musicians m ON m.slug = $${params.length}
                WHERE ea.artist_id = m.artist_id
                   OR ea.artist_id IN (SELECT am.artist_id FROM artist_members am WHERE am.musician_id = m.id))`);
  }
  if (opts.genre) {
    params.push(opts.genre);
    where.push(`e.id IN (SELECT ea.event_id FROM event_artists ea JOIN artists a ON a.id = ea.artist_id
                WHERE $${params.length} = ANY(a.genre_keys))`);
  }
  if (opts.days) { params.push(opts.days); where.push(`e.event_date < ${TODAY} + $${params.length}::int`); }
  params.push(opts.limit ?? 500);
  return query<Gig>(`${GIG_SELECT} WHERE ${where.join(" AND ")}
    ORDER BY e.event_date, e.start_time NULLS LAST, e.title LIMIT $${params.length}`, params);
}

async function pastGigsUncached(opts: { venue?: string; artist?: string; limit?: number }): Promise<Gig[]> {
  const where = ["e.publish_state IN ('published','tbc')", `e.event_date < ${TODAY}`];
  if (!opts.venue) where.push(LIVE_V);
  const params: unknown[] = [];
  if (opts.venue) { params.push(opts.venue); where.push(`v.slug = $${params.length}`); }
  if (opts.artist) {
    params.push(opts.artist);
    where.push(`e.id IN (SELECT ea.event_id FROM event_artists ea JOIN artists a ON a.id = ea.artist_id
                WHERE a.slug = $${params.length})`);
  }
  params.push(opts.limit ?? 30);
  return query<Gig>(`${GIG_SELECT} WHERE ${where.join(" AND ")}
    ORDER BY e.event_date DESC LIMIT $${params.length}`, params);
}

export type SourceRef = { url: string; kind: string; last_seen: string };

export type GigDetail = Gig & {
  confidence: number;
  first_seen_at: string;
  sources: SourceRef[];
  venue: Venue;
};

async function getGigUncached(slug: string): Promise<GigDetail | null> {
  const gig = await one<Gig & { id: number; venue_id: number; confidence: number }>(
    `${GIG_SELECT.replace("SELECT e.slug", "SELECT e.id, e.venue_id, e.confidence, e.slug")}
     WHERE e.slug = $1 AND (e.publish_state IN ('published','tbc') OR e.status <> 'scheduled')`, [slug]);
  if (!gig) return null;
  const [sources, venue] = await Promise.all([
    query<SourceRef>(`SELECT DISTINCT ON (COALESCE(s.url, src.url)) COALESCE(s.url, src.url) AS url,
                        src.kind, max(s.seen_at) OVER (PARTITION BY COALESCE(s.url, src.url)) AS last_seen
                      FROM sightings s JOIN sources src ON src.id = s.source_id
                      WHERE s.event_id = $1 ORDER BY COALESCE(s.url, src.url)`, [gig.id]),
    getVenueById(gig.venue_id),
  ]);
  return { ...gig, sources, venue: venue! };
}

// ---- artists -----------------------------------------------------------------

export type Media = { kind: string; external_id: string; title: string | null; published_at: string | null };

export type Artist = {
  id: number;
  slug: string;
  name: string;
  instagram: string | null;
  website: string | null;
  spotify_artist_id: string | null;
  youtube_channel_id: string | null;
  bio: string | null;
  /** Where the bio came from: a page we read (web), the venue's own listing (venue),
      or built from the gigs we hold (site). See pipeline/tourdates/bios.py. */
  bio_source: string | null;
  bio_basis: "web" | "venue" | "site" | null;
  hometown: string | null;
  genres: string[];
  genre_keys: string[];
  /** Researched About section, from db/seed/artist_profiles.json. See pipeline/tourdates/profiles.py. */
  profile: Profile | null;
  updated_at: string;
};

export type Profile = {
  about: string[];
  facts?: { label: string; value: string }[];
  records?: { title: string; year?: number; kind?: string }[];
  known_for?: string[];
  sources: string[];
  /** ISO date the facts were last researched. */
  checked?: string;
};

export type ArtistStats = {
  total: number;
  upcoming: number;
  venues: number;
  suburbs: number;
  first_seen: string | null;
  free_share: number | null;
  top_weekday: string | null;
  usual_start: string | null;
};

async function getArtistUncached(slug: string) {
  const artist = await one<Artist>("SELECT * FROM artists WHERE slug = $1", [slug]);
  if (!artist) return null;
  const [media, stats, billedWith, venues, members, alsoIn] = await Promise.all([
    query<Media>(`SELECT kind, external_id, title, published_at FROM artist_media WHERE artist_id = $1
                  ORDER BY published_at DESC NULLS LAST`, [artist.id]),
    one<ArtistStats>(`
      WITH g AS (SELECT e.* , v.suburb FROM events e JOIN venues v ON v.id = e.venue_id
                 JOIN event_artists ea ON ea.event_id = e.id
                 WHERE ea.artist_id = $1 AND e.publish_state IN ('published','tbc') AND e.event_date IS NOT NULL)
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE event_date >= ${TODAY})::int AS upcoming,
             count(DISTINCT venue_id)::int AS venues,
             count(DISTINCT suburb)::int AS suburbs,
             min(event_date)::text AS first_seen,
             round(100.0 * count(*) FILTER (WHERE is_free) / NULLIF(count(*) FILTER (WHERE is_free IS NOT NULL), 0))::int AS free_share,
             (SELECT trim(to_char(event_date, 'Day')) FROM g GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1) AS top_weekday,
             (SELECT start_time::text FROM g WHERE start_time IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1) AS usual_start
      FROM g`, [artist.id]),
    query<ArtistRef & { shared: number }>(`
      SELECT a.slug, a.name, count(*)::int AS shared FROM event_artists me
      JOIN event_artists other ON other.event_id = me.event_id AND other.artist_id <> me.artist_id
      JOIN artists a ON a.id = other.artist_id
      JOIN events e ON e.id = me.event_id AND e.publish_state IN ('published','tbc')
      WHERE me.artist_id = $1 GROUP BY a.slug, a.name ORDER BY shared DESC, a.name LIMIT 12`, [artist.id]),
    query<{ slug: string; name: string; suburb: string; gigs: number }>(`
      SELECT v.slug, v.name, v.suburb, count(*)::int AS gigs FROM event_artists ea
      JOIN events e ON e.id = ea.event_id AND e.publish_state IN ('published','tbc')
      JOIN venues v ON v.id = e.venue_id
      WHERE ea.artist_id = $1 GROUP BY v.slug, v.name, v.suburb ORDER BY gigs DESC, v.name`, [artist.id]),
    query<Member>(`
      SELECT m.slug, m.name, am.role, am.source, am.basis,
             COALESCE((SELECT json_agg(json_build_object('slug', a.slug, 'name', a.name) ORDER BY a.name)
                       FROM artist_members o JOIN artists a ON a.id = o.artist_id
                       WHERE o.musician_id = m.id AND o.artist_id <> $1), '[]') AS other_bands
      FROM artist_members am JOIN musicians m ON m.id = am.musician_id
      WHERE am.artist_id = $1 ORDER BY am.position, m.name`, [artist.id]),
    // Bands this act's own performer also plays in (a solo artist who's in a band too).
    query<ArtistRef & { role: string | null; musician: string }>(`
      SELECT a.slug, a.name, am.role, m.slug AS musician FROM musicians m
      JOIN artist_members am ON am.musician_id = m.id JOIN artists a ON a.id = am.artist_id
      WHERE m.artist_id = $1 AND a.id <> $1 ORDER BY a.name`, [artist.id]),
  ]);
  return { artist, media, stats: stats!, billedWith, venues, members, alsoIn };
}

export type Member = {
  slug: string; name: string; role: string | null; source: string | null; basis: "web" | "name";
  /** Other bands on the site they also play in. */
  other_bands: ArtistRef[];
};

export type Musician = { id: number; slug: string; name: string; updated_at: string; own: ArtistRef | null };

async function getMusicianUncached(slug: string) {
  const m = await one<Musician>(`
    SELECT m.id, m.slug, m.name, m.updated_at,
           (SELECT json_build_object('slug', a.slug, 'name', a.name) FROM artists a WHERE a.id = m.artist_id) AS own
    FROM musicians m WHERE m.slug = $1`, [slug]);
  if (!m) return null;
  const bands = await query<ArtistRef & { role: string | null; source: string | null; basis: "web" | "name"; upcoming: number }>(`
    SELECT a.slug, a.name, am.role, am.source, am.basis,
           (SELECT count(*)::int FROM event_artists ea JOIN events e ON e.id = ea.event_id
            WHERE ea.artist_id = a.id AND ${VISIBLE} AND e.event_date >= ${TODAY} AND ${LIVE_E}) AS upcoming
    FROM artist_members am JOIN artists a ON a.id = am.artist_id
    WHERE am.musician_id = $1 ORDER BY upcoming DESC, a.name`, [m.id]);
  return { musician: m, bands };
}

/** Musicians whose bands have a published gig on the site, for static params and the sitemap. */
export async function listMusicians() {
  return query<{ slug: string; name: string; bands: number; updated_at: string }>(`
    SELECT m.slug, m.name, count(DISTINCT am.artist_id)::int AS bands,
           to_char(m.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at
    FROM musicians m JOIN artist_members am ON am.musician_id = m.id
    WHERE EXISTS (SELECT 1 FROM event_artists ea JOIN events e ON e.id = ea.event_id
                  WHERE ea.artist_id = am.artist_id AND e.publish_state IN ('published','tbc') AND ${LIVE_E})
    GROUP BY m.id ORDER BY m.name`);
}

export async function listArtists(): Promise<(ArtistRef & { next_date: string | null; upcoming: number })[]> {
  return query(`
    SELECT a.slug, a.name, min(e.event_date) FILTER (WHERE e.event_date >= ${TODAY})::text AS next_date,
           count(*) FILTER (WHERE e.event_date >= ${TODAY})::int AS upcoming
    FROM artists a JOIN event_artists ea ON ea.artist_id = a.id
    JOIN events e ON e.id = ea.event_id AND ${VISIBLE} AND ${LIVE_E}
    GROUP BY a.slug, a.name ORDER BY upcoming DESC, a.name`);
}

export type ArtistListing = ArtistRef & {
  genres: string[];
  /** Upcoming gig dates, soonest first. Empty for acts with nothing listed. */
  dates: string[];
  /** Their most recent gig that has been and gone. */
  last_date: string | null;
  /** The Sydney date we first listed them, for the "New to the site" sort. */
  added: string;
};

/** Every act we've listed a gig for, with their upcoming dates, for the artists directory. */
export async function listArtistsForBrowser(): Promise<ArtistListing[]> {
  return query(`
    SELECT a.slug, a.name, a.genre_keys AS genres,
           COALESCE(array_agg(e.event_date::text ORDER BY e.event_date)
                    FILTER (WHERE e.event_date >= ${TODAY}), '{}') AS dates,
           max(e.event_date) FILTER (WHERE e.event_date < ${TODAY})::text AS last_date,
           (a.created_at AT TIME ZONE 'Australia/Sydney')::date::text AS added
    FROM artists a JOIN event_artists ea ON ea.artist_id = a.id
    JOIN events e ON e.id = ea.event_id AND ${VISIBLE} AND ${LIVE_E}
    GROUP BY a.id, a.slug, a.name, a.genre_keys, a.created_at
    ORDER BY a.name`);
}

// ---- venues ------------------------------------------------------------------

export type Venue = {
  id: number;
  slug: string;
  name: string;
  suburb: string;
  address: string | null;
  postcode: string | null;
  lat: number | null;
  lng: number | null;
  website: string | null;
  instagram: string | null;
  status: string;
  notes: string | null;
  updated_at: string;
  region_slug: string;
  region_name: string;
  city_slug: string;
  region_status: string;
};

async function getVenueById(id: number) {
  return one<Venue>("SELECT * FROM venues WHERE id = $1", [id]);
}

export type VenueStats = {
  next30: number;
  tracked: number;
  acts: number;
  free_share: number | null;
  usual_start: string | null;
  nights: { day: string; n: number }[];
};

async function getVenueUncached(slug: string) {
  const venue = await one<Venue>(`SELECT v.*, r.slug AS region_slug, r.name AS region_name, r.city_slug,
                                        r.status AS region_status
                                 FROM venues v LEFT JOIN regions r ON r.id = v.region_id
                                 WHERE v.slug = $1 AND v.status <> 'hidden'`, [slug]);
  if (!venue) return null;
  const [stats, regulars, sources] = await Promise.all([
    one<VenueStats>(`
      WITH g AS (SELECT * FROM events e WHERE e.venue_id = $1 AND e.publish_state IN ('published','tbc')
                 AND e.event_date IS NOT NULL)
      SELECT count(*) FILTER (WHERE event_date >= ${TODAY} AND event_date < ${TODAY} + 30)::int AS next30,
             count(*)::int AS tracked,
             (SELECT count(DISTINCT ea.artist_id) FROM event_artists ea WHERE ea.event_id IN (SELECT id FROM g))::int AS acts,
             round(100.0 * count(*) FILTER (WHERE is_free) / NULLIF(count(*) FILTER (WHERE is_free IS NOT NULL), 0))::int AS free_share,
             (SELECT start_time::text FROM g WHERE start_time IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1) AS usual_start,
             COALESCE((SELECT json_agg(json_build_object('day', d, 'n', n) ORDER BY dow) FROM (
                 SELECT extract(isodow FROM event_date)::int AS dow, trim(to_char(event_date, 'Dy')) AS d, count(*)::int AS n
                 FROM g GROUP BY 1, 2) x), '[]') AS nights
      FROM g`, [venue.id]),
    query<ArtistRef & { gigs: number }>(`
      SELECT a.slug, a.name, count(*)::int AS gigs FROM events e
      JOIN event_artists ea ON ea.event_id = e.id JOIN artists a ON a.id = ea.artist_id
      WHERE e.venue_id = $1 AND e.publish_state IN ('published','tbc')
      GROUP BY a.slug, a.name HAVING count(*) > 1 ORDER BY gigs DESC, a.name LIMIT 10`, [venue.id]),
    query<{ url: string; kind: string; last_ok_at: string | null; status: string }>(`
      SELECT url, kind, (last_ok_at AT TIME ZONE 'Australia/Sydney')::date::text AS last_ok_at, status FROM sources
      WHERE venue_id = $1 AND kind <> 'email' AND status <> 'disabled' ORDER BY trust DESC`, [venue.id]),
  ]);
  return { venue, stats: stats!, regulars, sources };
}

export async function listVenues(opts: { region?: string; suburb?: string } = {}) {
  const params: unknown[] = [];
  let where = "v.status <> 'hidden'";
  if (opts.region) {
    params.push(opts.region);
    where += ` AND v.region_id = (SELECT id FROM regions WHERE slug = $${params.length})`;
  } else where = LIVE_V;
  if (opts.suburb) { params.push(opts.suburb); where += ` AND lower(v.suburb) = lower($${params.length})`; }
  return query<{ slug: string; name: string; suburb: string; region_slug: string; upcoming: number; next_date: string | null }>(`
    SELECT v.slug, v.name, v.suburb, r.slug AS region_slug,
           count(e.id) FILTER (WHERE e.event_date >= ${TODAY})::int AS upcoming,
           min(e.event_date) FILTER (WHERE e.event_date >= ${TODAY})::text AS next_date
    FROM venues v JOIN regions r ON r.id = v.region_id
    LEFT JOIN events e ON e.venue_id = v.id AND ${VISIBLE}
    WHERE ${where} GROUP BY v.slug, v.name, v.suburb, r.slug ORDER BY upcoming DESC, v.name`, params);
}

/** Venues with coordinates, for the map. Same visibility rules as the venue list. */
export async function mapPins(region?: string) {
  const params: unknown[] = [];
  let where = "v.status <> 'hidden' AND v.lat IS NOT NULL";
  if (region) { params.push(region); where += ` AND v.region_id = (SELECT id FROM regions WHERE slug = $${params.length})`; }
  else where = `${LIVE_V} AND v.lat IS NOT NULL`;
  return query<{ slug: string; name: string; suburb: string; lat: number; lng: number; upcoming: number; note: string | null }>(`
    SELECT v.slug, v.name, v.suburb, v.lat, v.lng,
           count(e.id) FILTER (WHERE e.event_date >= ${TODAY})::int AS upcoming,
           (SELECT to_char(min(e2.event_date), 'Dy FMDD Mon') FROM events e2
             WHERE e2.venue_id = v.id AND e2.event_date >= ${TODAY}
               AND e2.status = 'scheduled' AND e2.publish_state IN ('published','tbc')) AS note
    FROM venues v LEFT JOIN events e ON e.venue_id = v.id AND ${VISIBLE}
    WHERE ${where}
    GROUP BY v.id, v.slug, v.name, v.suburb, v.lat, v.lng
    ORDER BY upcoming DESC, v.name`, params);
}

// ---- genres -------------------------------------------------------------------------

/** Upcoming gigs per genre key (a gig counts once per genre on its bill). */
export async function genreCounts(region?: string): Promise<Record<string, number>> {
  const rows = await query<{ k: string; n: number }>(`
    SELECT u.k, count(DISTINCT e.id)::int AS n
    FROM events e JOIN venues v ON v.id = e.venue_id
    JOIN event_artists ea ON ea.event_id = e.id JOIN artists a ON a.id = ea.artist_id,
         unnest(a.genre_keys) AS u(k)
    WHERE ${VISIBLE} AND e.event_date >= ${TODAY}
      AND ${region ? "v.status <> 'hidden' AND v.region_id = (SELECT id FROM regions WHERE slug = $1)" : LIVE_V}
    GROUP BY u.k`, region ? [region] : []);
  return Object.fromEntries(rows.map((r) => [r.k, r.n]));
}

/** Artists in a genre, soonest gig first. */
export async function genreArtists(key: string): Promise<(ArtistRef & { upcoming: number })[]> {
  return query(`
    SELECT a.slug, a.name, count(e.id)::int AS upcoming
    FROM artists a JOIN event_artists ea ON ea.artist_id = a.id
    JOIN events e ON e.id = ea.event_id AND ${VISIBLE} AND e.event_date >= ${TODAY} AND ${LIVE_E}
    WHERE $1 = ANY(a.genre_keys)
    GROUP BY a.slug, a.name ORDER BY min(e.event_date), a.name LIMIT 60`, [key]);
}

// ---- areas, totals, search ---------------------------------------------------------

export type Area = { name: string; venues: number; upcoming: number; region_slug: string; city_slug: string };

/** Suburbs with venues, busiest first: in one region, or across the live regions. */
export async function listAreas(region?: string): Promise<Area[]> {
  return query<Area>(`
    SELECT v.suburb AS name, r.slug AS region_slug, r.city_slug,
           count(DISTINCT v.id)::int AS venues,
           count(e.id) FILTER (WHERE e.event_date >= ${TODAY})::int AS upcoming
    FROM venues v JOIN regions r ON r.id = v.region_id
    LEFT JOIN events e ON e.venue_id = v.id AND ${VISIBLE}
    WHERE ${region ? "v.status <> 'hidden' AND r.slug = $1" : LIVE_V}
    GROUP BY v.suburb, r.slug, r.city_slug ORDER BY upcoming DESC, v.suburb`, region ? [region] : []);
}

export async function totals() {
  return one<{ gigs: number; venues: number; acts: number; sources: number; last_checked: string | null }>(`
    SELECT (SELECT count(*) FROM events e WHERE ${VISIBLE} AND ${LIVE_E} AND e.event_date >= ${TODAY})::int AS gigs,
           (SELECT count(DISTINCT e.venue_id) FROM events e WHERE ${VISIBLE} AND ${LIVE_E} AND e.event_date >= ${TODAY})::int AS venues,
           (SELECT count(DISTINCT ea.artist_id) FROM event_artists ea JOIN events e ON e.id = ea.event_id
             WHERE ${VISIBLE} AND ${LIVE_E} AND e.event_date >= ${TODAY})::int AS acts,
           (SELECT count(*) FROM sources WHERE status IN ('ok','degraded'))::int AS sources,
           (GREATEST((SELECT max(last_fetched_at) FROM sources), (SELECT max(last_checked_at) FROM events))
             AT TIME ZONE 'Australia/Sydney')::date::text AS last_checked`);
}

export async function search(q: string) {
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const [artists, venues] = await Promise.all([
    query<ArtistRef>(`SELECT slug, name FROM artists WHERE name ILIKE $1 OR name_key % lower($2)
                      ORDER BY similarity(name_key, lower($2)) DESC LIMIT 20`, [like, q]),
    query<{ slug: string; name: string; suburb: string }>(
      `SELECT slug, name, suburb FROM venues v WHERE ${LIVE_V} AND (name ILIKE $1 OR suburb ILIKE $1)
       ORDER BY name LIMIT 20`, [like]),
  ]);
  return { artists, venues };
}

export async function sitemapRows() {
  return query<{ path: string; updated_at: string }>(`
    SELECT '/gigs/' || e.slug AS path, to_char(e.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at FROM events e
      WHERE e.publish_state IN ('published','tbc') AND e.status = 'scheduled' AND ${LIVE_E}
        AND (e.event_date IS NULL OR e.event_date >= ${TODAY} - 60)
    UNION ALL
    SELECT '/artists/' || a.slug, to_char(a.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM artists a
      WHERE EXISTS (SELECT 1 FROM event_artists ea JOIN events e ON e.id = ea.event_id
                    WHERE ea.artist_id = a.id AND e.publish_state IN ('published','tbc') AND ${LIVE_E})
    UNION ALL
    SELECT '/musicians/' || m.slug, to_char(m.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM musicians m
      WHERE (m.artist_id IS NOT NULL OR (SELECT count(*) FROM artist_members x WHERE x.musician_id = m.id) >= 2)
        AND EXISTS (SELECT 1 FROM artist_members am JOIN event_artists ea ON ea.artist_id = am.artist_id
                    JOIN events e ON e.id = ea.event_id
                    WHERE am.musician_id = m.id AND e.publish_state IN ('published','tbc') AND ${LIVE_E})
    UNION ALL
    SELECT '/venues/' || v.slug, to_char(v.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM venues v WHERE ${LIVE_V}`);
}

// ---- per-request de-duplication ----------------------------------------------
// generateMetadata and the page body both ask for the same rows, and a gig page asks for every
// act on the bill. React's cache() makes the repeats free within one render, which matters on
// Cloudflare's free plan where each render gets about 10 ms of CPU.
const byKey = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => {
  const cached = cache((key: string) => fn(...(JSON.parse(key) as A)));
  return (...a: A) => cached(JSON.stringify(a));
};

export const upcomingGigs = byKey(upcomingGigsUncached);
export const pastGigs = byKey(pastGigsUncached);
export const getGig = byKey(getGigUncached);
export const getArtist = byKey(getArtistUncached);
export const getMusician = byKey(getMusicianUncached);
export const getVenue = byKey(getVenueUncached);
