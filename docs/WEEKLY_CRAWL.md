# Weekly crawl (done by Claude, no API costs)

One Claude scheduled task per region, each on its own day (Northern Beaches: Thursday morning).
Claude reads the venue pages itself (web fetch / browser), updates that region's seed data, and writes the
changes to the live Neon database. The database is the source of truth for the site; the CSVs in
`db/seed/regions/<region>/` are the record of what was found.

**`REGION`** below is the region slug the scheduled task names (e.g. `northern-beaches`). Work only on that
region's folder and venues; never touch another region's files.

## Fixed details
- Repo: https://github.com/dee-digital/tourdates (public; cloning needs no login)
- Neon project `divine-math-63129026`, database `tourdates` (Sydney). Use the Neon connector's `run_sql` /
  `run_sql_transaction`; never DELETE or DROP anything.
- Hosting: Cloudflare Worker `tourdates` (builds from `main`, root `site/`). Live URL https://tourdates.info
  (backup: https://tourdates.accounts-779.workers.dev). Pages refresh hourly from the database by themselves.
  The old Vercel project (`prj_670TJJaqmebL8fxqD58ZFED5BObM`) no longer serves the domain; don't deploy to it.
- Timezone: Australia/Sydney. Region settings (name, status, area filters) are in `db/seed/regions.json`.

## Steps
1. **Set up.** Clone the repo. Start a local Postgres 15+ with `pg_trgm`, then in `pipeline/`:
   `pip install -e .` · `DATABASE_URL=… tourdates migrate` · `tourdates seed` (loads the CSVs as they stand).
2. **Read every source.** For each venue in `db/seed/regions/REGION/venues.csv` with a `gig_page`, read the page
   (use a browser for `fetch_method=browser`, e.g. Bucketty's) and list every upcoming live music gig
   exactly as written: date, time, acts, price.
   - `fetch_method=poster` (e.g. Dad & Dave's Brewing): the lineup is published as an image, not text, so a
     scraper sees nothing. Fetch the page's `og:image` (or the image named in `notes`), open that image URL
     directly and read the lineup off it. Opening the image URL also sidesteps any age gate on the page —
     never click an age or consent gate on the reader's behalf. Posters usually cover one month and are
     replaced near the end of it, so check the image URL's version each week: if it hasn't changed and its
     last date has passed, the venue simply hasn't posted the next month yet. Treat anything you can't read
     clearly as not listed, rather than guessing a name or time. Also check the region's listings sites each week (below) and do
   a web search for new gig listings in the region's main suburbs.
   - `northern-beaches`: https://www.pittwateronlinenews.com/events-in-sydney.php (Avalon Bowlo, Pittwater venues),
     https://allevents.in/mona-vale/music; search Manly, Dee Why, Brookvale, Avalon, Mona Vale, Newport.
     Acts to look out for (local regulars the site owner has asked us to follow; search for their upcoming
     Northern Beaches dates and list them like any other gig, under the name given here):
     - **Matty B** (Matt Bullivant), DJ, electronic and dance. Instagram `@mattybrrrllll`; mixes on SoundCloud.
       Lineups may write "DJ Matty B" or "Matt Bullivant": list him as `Matty B` with instagram `@mattybrrrllll`.
   Skip trivia, comedy, markets, karaoke, kids' shows, sport, and listings that name no act.
   - **Follow every gig through to its ticket or booking page** (Moshtix, Oztix, Humanitix, Eventbrite, TryBooking,
     Flicket, Ticketek, Ticketmaster, a venue's own booking page, or the Tickets link on Songkick / Bandsintown / the
     event page). Listings often leave out what the ticket page has: set and door times, support acts, prices. Take
     those from the ticket page, and record its URL in the gig's `tickets` column, stripped of tracking parameters
     (`utm_*`, `fbclid` and the like) and unwrapped from link wrappers such as Outlook safelinks. A free gig with a
     registration form counts. Where the ticket page and the listing disagree (date, weekday, time, price), say so in
     `about` and in the report rather than picking one. If a listing site hides the ticket link (Songkick and
     Bandsintown often show only "moshtix" with no URL), look for the show on the venue's own website before giving
     up: venues usually link straight to their ticket pages. A ticket page you can't read (Moshtix and Flicket block
     or need a browser) still goes in `tickets` when the venue's own page links to it.
3. **Update the CSVs.** Append new gigs to `db/seed/regions/REGION/gigs.csv` (one row per act; acts at the same show share
   date, venue and `event`; ISO dates; `source` = the page it came from; `tickets` = the ticket or booking page, on any
   one row of the show). A time, price or ticket link found later for a gig already listed goes into its existing row:
   the delta updates gigs Neon already has. Never guess a year or fix a weekday:
   if the weekday doesn't match the date, leave `date` blank and explain in `about`. Add new venues to
   `db/seed/regions/REGION/venues.csv` (`fetch_method=instagram` when there's no web listing); a venue outside
   the region belongs in that region's folder, or nowhere yet. Don't edit rows for past dates. If a new venue's
   suburb isn't in one of the region's `zones` in `regions.json`, add it to the nearest zone.
   **Genres:** every new act needs a line in `db/seed/artist_genres.csv` (`artist,genres,basis`). Use the venue's
   blurb first, then a quick web search for the act; pick one or two keys from `pipeline/tourdates/genres.py`
   (`rock|indie|covers|folk|blues|soul|jazz|country|electronic|hiphop|reggae|choir|shows`, `|`-separated) and
   set `basis` to `listing`, `web`, `known`, `venue` or `bill` (a guess from the rest of the bill). If you can't
   tell, leave it out: `tourdates seed` falls back to keywords, then the bill, then the venue's usual genre.
   Fix any earlier guess that this week's research proves wrong.
   **Bios:** every new act also needs a line in `db/seed/artist_bios.csv` (`artist,bio,source,basis`).
   One or two plain sentences saying who they are, and never written from imagination. Look for the act's
   own site, Instagram, Spotify or Bandcamp first; failing that a label, festival or reference page. Put the
   page you used in `source` and set `basis` to `web`. If the venue's blurb is the only thing written about
   them, leave the row out: `tourdates bios` keeps the venue's words by itself. If you find nothing at all,
   leave the row out too and it falls back to a line built from the gigs we already hold. Never pad a bio
   with detail you didn't read somewhere, and never carry over a venue's scheduling note ("Headliner",
   "Original set", "Solo acoustic session") as a description - those are dropped on purpose.
4. **Load into Neon.**
   - Re-create the local DB and `tourdates seed` again (it loads every region, which the delta needs),
     then `tourdates genres` and `tourdates bios` so new acts carry a genre and a description.
   - Query Neon for existing slugs (SQL in the docstring of `tools/neon_delta.py`), save as JSON,
     run `python3 tools/neon_delta.py slugs.json`, and execute the statements in `/tmp/delta.json`
     with `run_sql_transaction`, in order. They insert what's missing, add acts newly added to gigs Neon already
     has, update upcoming gigs' times, prices and ticket links (never blanking a value), and resync genres and bios.
     Include the optional `details` and `artist_hashes` columns in the slug query so the resyncs only carry what
     changed.
   - Gigs that have **disappeared**: for each upcoming Neon gig whose source page you read successfully this week
     and that no longer lists it, `UPDATE events SET missing_streak = missing_streak + 1 WHERE slug = …`;
     when `missing_streak` reaches 2, also set `status='removed', publish_state='held'`. Gigs still listed:
     `missing_streak = 0, last_seen_at = now(), last_checked_at = now()`.
   - Finally `UPDATE sources SET last_fetched_at = now(), last_ok_at = now()` for the sources you read.
5. **Publish.** Commit the CSV changes and push to `main`: Cloudflare rebuilds and deploys automatically
   (about 5 minutes). If pushing isn't possible, the site still picks up the new gigs from Neon within the
   hour, as each page refreshes itself; say so in the report.
6. **Check** the region's page (`/<city_slug>/REGION`, e.g. /sydney/northern-beaches) shows the new gigs. If the
   region's status is `building`, also report its totals (venues with online lineups, upcoming gigs) against the
   launch bar in `docs/ADD_A_REGION.md`, and say if it's ready to go live. Then report: gigs added, gigs taken down, new venues,
   anything odd (date/weekday mismatches, conflicting prices).

## Band members

Line-ups live in `db/seed/artist_members.csv` (artist, member, role, source, basis, key). Add a band only from a
published line-up: the band's own site, its agent or label, a reference page or a listing that names who plays.
No Instagram. Use `basis=name` only when the act's name says who is in it ("Stella & Sophia Julius").
If a listing names only the frontperson, add just them. If two different people share a name, give one a `key`
such as `john-smith-drums`. Load with `tourdates members`; `tourdates members --sql` prints the SQL for Neon.

### Line-ups sent in from artist pages

Each week, read new rows: `SELECT a.name, s.* FROM lineup_submissions s JOIN artists a ON a.id = s.artist_id
WHERE s.handled_at IS NULL ORDER BY s.created_at`. Add one to artist_members.csv with `basis=band` when it
comes from a member or manager and looks right: real names, a sensible number of people, matching any published
photos or billing. A fan's line-up needs a published source like any other (`basis=web`). Never copy the
`contact` value anywhere. Then set `handled_at = now()` on the row, whether added or not.
Facebook "About" pages and booking agency pages count as published sources.

## Artist profiles (About sections)

Longer write-ups for artist pages live in `db/seed/artist_profiles.json`, keyed by the artist's name as listed.
Each has story paragraphs (`about`, in the site's own voice), facts at a glance (`facts`: origin, label, awards…),
`records`, `known_for` songs, the `sources` it was researched from, and the `checked` date. Opinions can be ours;
every fact must come from a listed source. These are written on request, not by the weekly crawl. Load with
`tourdates profiles`; `tourdates profiles --sql` prints the SQL for Neon (run `tourdates migrate` against Neon once
first, or `ALTER TABLE artists ADD COLUMN IF NOT EXISTS profile JSONB;`).
