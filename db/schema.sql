-- tourdates.info schema (Postgres 15+)
-- Everything the pipeline writes is traceable to a source and a sighting,
-- so confidence can be recomputed and nothing is ever silently deleted.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS regions (
  id          SERIAL PRIMARY KEY,
  slug        TEXT UNIQUE NOT NULL,          -- e.g. northern-beaches
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'Australia/Sydney'
);
-- A region is a launchable area with its own hub page (/sydney/northern-beaches).
-- 'building' regions are crawled and stored but kept off the menu, lists and sitemap
-- (and noindexed) until they have enough gigs to look alive. Settings live in db/seed/regions.json.
ALTER TABLE regions ADD COLUMN IF NOT EXISTS city      TEXT NOT NULL DEFAULT 'Sydney';
ALTER TABLE regions ADD COLUMN IF NOT EXISTS city_slug TEXT NOT NULL DEFAULT 'sydney';
ALTER TABLE regions ADD COLUMN IF NOT EXISTS state     TEXT NOT NULL DEFAULT 'NSW';
ALTER TABLE regions ADD COLUMN IF NOT EXISTS status    TEXT NOT NULL DEFAULT 'building';
ALTER TABLE regions ADD COLUMN IF NOT EXISTS sort      INT NOT NULL DEFAULT 100;
ALTER TABLE regions ADD COLUMN IF NOT EXISTS tagline   TEXT;
ALTER TABLE regions ADD COLUMN IF NOT EXISTS phrase    TEXT;  -- "on the Northern Beaches", "in Wollongong"
ALTER TABLE regions ADD COLUMN IF NOT EXISTS nickname  TEXT;  -- "the beaches", for the home headline
ALTER TABLE regions ADD COLUMN IF NOT EXISTS intro     TEXT;
ALTER TABLE regions ADD COLUMN IF NOT EXISTS place     TEXT;  -- for the acknowledgement of country
ALTER TABLE regions ADD COLUMN IF NOT EXISTS zones     JSONB NOT NULL DEFAULT '[]';
DO $$ BEGIN
  ALTER TABLE regions ADD CONSTRAINT regions_status_check CHECK (status IN ('live','building','hidden'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS venues (
  id                SERIAL PRIMARY KEY,
  slug              TEXT UNIQUE NOT NULL,
  name              TEXT NOT NULL,
  suburb            TEXT NOT NULL,
  region_id         INT REFERENCES regions(id),
  address           TEXT,
  lat               DOUBLE PRECISION,
  lng               DOUBLE PRECISION,
  website           TEXT,
  instagram         TEXT,                    -- handle without @
  status            TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','possibly_closed','hidden')),
  notes             TEXT,
  last_gig_seen_at  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Anything we crawl: a venue gig page, a ticketing listing, an aggregator,
-- or an Instagram account (venue or artist).
CREATE TABLE IF NOT EXISTS sources (
  id                    SERIAL PRIMARY KEY,
  venue_id              INT REFERENCES venues(id),
  artist_id             INT,                 -- set for artist Instagram accounts
  kind                  TEXT NOT NULL
                        CHECK (kind IN ('venue_page','ticketing','aggregator','instagram','email')),
  url                   TEXT,                -- page URL, or instagram handle for kind=instagram
  fetch_method          TEXT NOT NULL DEFAULT 'http'
                        CHECK (fetch_method IN ('http','browser','instagram','email')),
  trust                 REAL NOT NULL DEFAULT 0.6,   -- venue's own site > ticketing > aggregator
  cadence_hours         INT NOT NULL DEFAULT 24,
  status                TEXT NOT NULL DEFAULT 'ok'
                        CHECK (status IN ('ok','degraded','broken','disabled')),
  last_fetched_at       TIMESTAMPTZ,
  last_ok_at            TIMESTAMPTZ,
  last_item_count       INT,
  typical_item_count    REAL,                -- rolling average, for health checks
  consecutive_failures  INT NOT NULL DEFAULT 0,
  UNIQUE (kind, url)
);

CREATE TABLE IF NOT EXISTS artists (
  id                  SERIAL PRIMARY KEY,
  slug                TEXT UNIQUE NOT NULL,
  name                TEXT NOT NULL,
  name_key            TEXT NOT NULL,         -- normalised for matching
  instagram           TEXT UNIQUE,           -- handle without @, lower-case
  website             TEXT,
  spotify_artist_id   TEXT,
  youtube_channel_id  TEXT,
  bio                 TEXT,
  hometown            TEXT,
  genres              TEXT[] NOT NULL DEFAULT '{}',
  enriched_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Our fixed genre keys for the site filter (see pipeline/tourdates/genres.py);
-- `genres` above keeps the raw labels from Spotify.
-- Postal code, for the venue's address in structured data (Google's event results want a full address).
ALTER TABLE venues ADD COLUMN IF NOT EXISTS postcode TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS genre_keys TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS artists_genre_keys ON artists USING gin (genre_keys);
CREATE INDEX IF NOT EXISTS artists_name_key_trgm ON artists USING gin (name_key gin_trgm_ops);

CREATE TABLE IF NOT EXISTS artist_aliases (
  artist_id  INT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  alias_key  TEXT NOT NULL,
  PRIMARY KEY (artist_id, alias_key)
);

-- Images and videos are never copied: we store official embed identifiers only.
CREATE TABLE IF NOT EXISTS artist_media (
  id            SERIAL PRIMARY KEY,
  artist_id     INT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL
                CHECK (kind IN ('youtube_video','spotify_artist','instagram_post','bandcamp','soundcloud')),
  external_id   TEXT NOT NULL,               -- video id, spotify id, IG permalink, etc.
  title         TEXT,
  published_at  TIMESTAMPTZ,
  source        TEXT,                        -- where we found it
  UNIQUE (artist_id, kind, external_id)
);

CREATE TABLE IF NOT EXISTS events (
  id                  SERIAL PRIMARY KEY,
  slug                TEXT UNIQUE NOT NULL,
  venue_id            INT NOT NULL REFERENCES venues(id),
  fingerprint         TEXT UNIQUE NOT NULL,  -- venue + date + normalised title/artists
  title               TEXT NOT NULL,
  event_date          DATE,                  -- null when the date could not be settled
  start_time          TIME,
  end_time            TIME,
  doors_time          TIME,
  entry_text          TEXT,                  -- "Free", "$40", "Ticketed (Moshtix)"
  price_min           NUMERIC(8,2),
  is_free             BOOLEAN,
  ticket_url          TEXT,
  description         TEXT,
  status              TEXT NOT NULL DEFAULT 'scheduled'
                      CHECK (status IN ('scheduled','cancelled','removed')),
  confidence          REAL NOT NULL DEFAULT 0,
  confidence_reasons  TEXT[] NOT NULL DEFAULT '{}',
  publish_state       TEXT NOT NULL DEFAULT 'held'
                      CHECK (publish_state IN ('published','tbc','held')),
  missing_streak      INT NOT NULL DEFAULT 0,  -- consecutive crawls where its source omitted it
  first_seen_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_checked_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_date_idx ON events (event_date);
CREATE INDEX IF NOT EXISTS events_venue_idx ON events (venue_id, event_date);

CREATE TABLE IF NOT EXISTS event_artists (
  event_id       INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  artist_id      INT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  billing_order  INT NOT NULL DEFAULT 0,
  set_time       TEXT,
  PRIMARY KEY (event_id, artist_id)
);

-- Every time a source shows an event we record a sighting.
-- Two sources agreeing is what lets the system publish without a human.
CREATE TABLE IF NOT EXISTS sightings (
  id           BIGSERIAL PRIMARY KEY,
  event_id     INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  source_id    INT NOT NULL REFERENCES sources(id),
  url          TEXT,
  raw          JSONB NOT NULL,
  verified     BOOLEAN,                      -- second AI pass agreed with the page
  seen_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sightings_event_idx ON sightings (event_id);

CREATE TABLE IF NOT EXISTS crawl_runs (
  id          BIGSERIAL PRIMARY KEY,
  source_id   INT NOT NULL REFERENCES sources(id),
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  http_status INT,
  item_count  INT,
  content_hash TEXT,
  error       TEXT
);

-- Pages the site should re-render after a pipeline run.
CREATE TABLE IF NOT EXISTS revalidate_queue (
  path        TEXT PRIMARY KEY,
  queued_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- User "report a problem" clicks trigger an automatic recrawl of the source.
CREATE TABLE IF NOT EXISTS reports (
  id          BIGSERIAL PRIMARY KEY,
  event_id    INT REFERENCES events(id),
  message     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at  TIMESTAMPTZ
);

-- Artist descriptions carry where they came from, like gigs carry their sightings.
ALTER TABLE artists ADD COLUMN IF NOT EXISTS bio_source TEXT;
ALTER TABLE artists ADD COLUMN IF NOT EXISTS bio_basis TEXT;

-- Band members. One row per person, so someone who plays in three local bands has one page
-- listing all three. `artist_id` links a member who also plays under their own name.
-- Filled only from db/seed/artist_members.csv: line-ups a band, its agent or a reference page published.
CREATE TABLE IF NOT EXISTS musicians (
  id          SERIAL PRIMARY KEY,
  slug        TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  artist_id   INT REFERENCES artists(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS artist_members (
  artist_id    INT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  musician_id  INT NOT NULL REFERENCES musicians(id) ON DELETE CASCADE,
  role         TEXT,                  -- "drums", "lead vocals, guitar"
  position     INT NOT NULL DEFAULT 0,
  source       TEXT,                  -- page that lists the line-up; NULL when the act's name says it
  basis        TEXT NOT NULL CHECK (basis IN ('web','name','band')),
  PRIMARY KEY (artist_id, musician_id)
);
CREATE INDEX IF NOT EXISTS artist_members_musician ON artist_members (musician_id);

-- 'band' = sent in by the band or its manager through the form on the artist page, then checked by us.
ALTER TABLE artist_members DROP CONSTRAINT IF EXISTS artist_members_basis_check;
ALTER TABLE artist_members ADD CONSTRAINT artist_members_basis_check CHECK (basis IN ('web','name','band'));

-- Line-ups sent in from artist pages. Never published automatically: reviewed at the weekly crawl,
-- then copied into db/seed/artist_members.csv. `contact` is only used to confirm, never shown.
CREATE TABLE IF NOT EXISTS lineup_submissions (
  id          BIGSERIAL PRIMARY KEY,
  artist_id   INT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  lineup      TEXT NOT NULL,
  relation    TEXT NOT NULL CHECK (relation IN ('member','manager','fan')),
  contact     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at  TIMESTAMPTZ
);

-- Long-form "About" section for an artist page: story paragraphs in the site's voice, facts at a glance,
-- records and best-known songs, and the pages it was researched from. Filled only from
-- db/seed/artist_profiles.json (see pipeline/tourdates/profiles.py).
ALTER TABLE artists ADD COLUMN IF NOT EXISTS profile JSONB;
