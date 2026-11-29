# tourdates.info

Every gig on Sydney's Northern Beaches, compiled automatically every week from venue
websites, ticketing pages and official Instagram accounts. No human review: confidence
rules decide what gets published.

```
db/          schema.sql + the Northern Beaches research (40 venues, 98 performances)
pipeline/    Python crawler: fetch → extract → check → score → store → enrich → revalidate
site/        Next.js 16 site: gig, artist, venue and suburb pages, JSON-LD, sitemap, llms.txt
.github/     the weekly scheduled run
```

## Run it locally

```bash
cp .env.example .env
docker compose up -d db
docker compose run --rm pipeline migrate
docker compose run --rm pipeline seed          # loads db/seed/*.csv
docker compose up site                         # http://localhost:3000
```

Without Docker: Postgres 15+ with `pg_trgm`, then

```bash
cd pipeline && pip install -e ".[browser,dev]" && playwright install chromium
tourdates migrate && tourdates seed
tourdates crawl --no-ai          # structured data only, no API cost
tourdates crawl                  # full run
tourdates status                 # source health and publish counts

cd ../site && npm install && npm run build && npm start
```

Tests: `cd pipeline && pytest` (rules, built from the real problems found on venue pages).
Add `TEST_DATABASE_URL=postgresql://…` to also run the database lifecycle tests.

## How a gig gets published without a human

| Evidence | Score |
|---|---|
| Venue's own site / ticketing / Instagram / aggregator | 0.70 / 0.65 / 0.60 / 0.50 |
| Came from schema.org data on the page | +0.15 |
| A second AI pass reads the page and agrees | +0.10 |
| Another source lists the same gig | +0.25 |
| Weekday doesn't match the date (7th Day's "Sun 30 Jan") | −0.45 |
| Odd time ("6:30am") | −0.30 |
| Every gig on the page is in the past (stale page) | −0.60 |
| Second AI pass disagrees | −0.50 |
| No named act ("Evergreen Xmas bands") | −0.20 |

**0.75 or more: published. 0.5 to 0.75: shown as "details to be confirmed". Below 0.5: held** and rechecked
at the next crawl. A gig missing from a healthy source on two weekly runs in a row is marked removed (never deleted).
A source that suddenly returns nothing is marked degraded, so nothing gets removed because a page broke.
After 3 failures it's broken, and the AI looks for the new gig page on the venue's homepage. Visitors'
"something wrong?" reports make the gig's sources due for a recheck at the next crawl.

Artists are matched by Instagram handle, then normalised name ("The Q.C. Collective" = "QC Collective"),
then a strict fuzzy match. Anything uncertain becomes a separate artist: two pages for one band is
better than one page for two bands.

## API keys and accounts

| What | Needed for | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | Reading pages with no structured data, poster images, Instagram posts; the second check | Haiku 5.5 does both (about US$0.005 a page). Pages whose visible content hasn't changed are skipped. Roughly US$0.10–0.50 a month for the Northern Beaches. |
| `IG_USER_ID`, `IG_ACCESS_TOKEN` | Instagram | Needs our own Instagram **business** account linked to a Facebook Page, a Meta app, and **Meta app review**. Business Discovery reads public Business and Creator accounts only, posts but not Stories. Personal accounts are skipped automatically. |
| `YOUTUBE_API_KEY` | Finding the band's channel and latest videos | YouTube Data API v3 (free quota is plenty for this region). |
| `SPOTIFY_CLIENT_ID/SECRET` | Spotify artist embed and genres | Client-credentials app at developer.spotify.com. |
| `REVALIDATE_SECRET` | Pipeline tells the site which pages changed | Same value in the site's and the pipeline's environment. |

GitHub secrets for the weekly run: `DATABASE_URL`, `ANTHROPIC_API_KEY`, `IG_USER_ID`, `IG_ACCESS_TOKEN`,
`YOUTUBE_API_KEY`, `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `REVALIDATE_SECRET`.

## Band websites, photos and videos

`tourdates enrich` (and the end of every crawl) fills in each artist's official website, YouTube channel,
latest videos, Spotify ID and recent Instagram posts. Nothing is copied: the site shows them with YouTube's,
Spotify's and Instagram's own embeds. Every match is checked before saving: the website must name the
band or link to their Instagram; a YouTube channel must link back to the band's Instagram or website, or
have a distinctive name; Spotify is skipped if more than one artist has that name.

## SEO and AI answer engines

- Every page is server-rendered HTML with no client-side data loading, refreshed hourly and immediately
  after each crawl (`/api/revalidate`).
- JSON-LD: `MusicEvent` (with Sydney's correct UTC offset, offers, performers), `MusicGroup` (with `sameAs`
  links and `VideoObject`s), `MusicVenue`, `BreadcrumbList`, `ItemList`.
- `/sitemap.xml` with real last-modified dates, `/robots.txt` welcoming GPTBot, ClaudeBot, PerplexityBot,
  Google-Extended and others, and `/llms.txt` listing the next fortnight's gigs in plain text.
- Every gig shows where it came from and when it was last checked: answer engines favour sources they can verify.

## Deploying

- **Database:** any hosted Postgres (Neon, Supabase, RDS). Run `tourdates migrate` and `tourdates seed` once.
- **Site:** Vercel (zero config) or the `site/Dockerfile` anywhere Node runs. Set `DATABASE_URL`, `SITE_URL`,
  `REVALIDATE_SECRET` (and `DATABASE_SSL=true` for hosted Postgres).
- **Pipeline:** the GitHub Actions workflow runs every Thursday at 6:17am Sydney time. Run it by hand from the
  Actions tab, optionally for one venue.

## Not built yet

- Inbound email for venues that only send lineups by email (In Situ). Sources of kind `email` are skipped.
- Venues whose handles we don't know yet: add an `instagram` column to `db/seed/venues.csv` (no @) and re-run `seed`.
- Venue addresses and map coordinates.
- More regions: add a region, venues and sources; the code isn't Northern Beaches-specific apart from the copy.

## Legal and good manners

The crawler obeys robots.txt, identifies itself, waits between requests to the same site, and only stores facts
(date, time, lineup, price) plus a link to the source. It never republishes venue copy, photos or posters.
Instagram is read only through Meta's official API. Check each ticketing site's terms before crawling it at volume,
and honour any venue or artist who asks to be removed. This isn't legal advice: get it checked before launch.
