# Adding a region

A region is an area with its own guide page, e.g. `/sydney/northern-beaches`. Adding one needs no code:
a settings entry, a folder of venues, and a weekly scheduled task.

## 1. Settings
Add an entry to `db/seed/regions.json` with `"status": "building"`:

| field | example | used for |
|---|---|---|
| `slug` | `eastern-beaches` | the URL and folder name |
| `name` | `Eastern Beaches` | headings, menus |
| `phrase` | `on the Eastern Beaches` / `in Wollongong` | "Live music on the Eastern Beaches" |
| `nickname` | `the beaches` | home headline, if it ever becomes the default region |
| `city`, `city_slug`, `state` | `Sydney`, `sydney`, `NSW` | `/sydney/...`; a region outside a city uses its own name, e.g. `central-coast` |
| `tagline` | `Bondi to Maroubra` | small line above the heading |
| `intro` | one or two sentences | the region page's lede |
| `place` | `the Eastern Beaches` | the acknowledgement of country |
| `sort` | `2` | order in lists |
| `zones` | 2–4 groups of suburbs | the area filter chips on the region page |

Every suburb a venue is in should sit in exactly one zone (the tests check for duplicates).

## 2. Venues
Create `db/seed/regions/<slug>/venues.csv` and `gigs.csv` (same columns as Northern Beaches). Find venues from:
council "what's on" pages, ticketing venue pages (Moshtix, Oztix, Humanitix), a map search for live music venues
and pubs in each suburb, local news what's-on columns, and venues' Instagram accounts. Record how hard each one
is to read (`difficulty`) and how (`fetch_method`).

## 3. Build it quietly
Load it into Neon with the weekly crawl steps (`tourdates seed`, `tools/neon_delta.py`). While it's `building`, the
region's pages work by URL but are `noindex`, and its gigs stay out of the home page, gig lists, venue list, genre
pages, search and sitemap.

Create a weekly scheduled task for it, a copy of the Northern Beaches one with `REGION` changed, on a different
day of the week.

## 4. Launch bar
Switch `status` to `live` (and push; the next delta copies it to Neon) once, for two weeks running, it has:
- **30+ venues**, of which **20+ publish lineups online** (web page, ticketing page or Instagram), and
- **40+ upcoming gigs** in the next 60 days.

Then submit the region page and new sitemap in Google Search Console.
