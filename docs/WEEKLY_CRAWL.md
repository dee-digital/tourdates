# Weekly crawl (done by Claude, no API costs)

Runs every Thursday morning as a Claude scheduled task. Claude reads the venue pages itself
(web fetch / browser), updates the seed data, and writes the changes to the live Neon database.
The database is the source of truth for the site; the CSVs in `db/seed/` are the record of what was found.

## Fixed details
- Repo: https://github.com/dee-digital/tourdates (public; cloning needs no login)
- Neon project `divine-math-63129026`, database `tourdates` (Sydney). Use the Neon connector's `run_sql` /
  `run_sql_transaction`; never DELETE or DROP anything.
- Vercel project `prj_670TJJaqmebL8fxqD58ZFED5BObM`, team `team_YwMto4rz8LGdev6VfbVm2E0M`.
  Live URL https://tourdates-dee-digital.vercel.app (tourdates.info once DNS is pointed).
- Timezone: Australia/Sydney. Only Northern Beaches venues.

## Steps
1. **Set up.** Clone the repo. Start a local Postgres 15+ with `pg_trgm`, then in `pipeline/`:
   `pip install -e .` · `DATABASE_URL=… tourdates migrate` · `tourdates seed` (loads the CSVs as they stand).
2. **Read every source.** For each venue in `db/seed/venues.csv` with a `gig_page`, read the page
   (use a browser for `fetch_method=browser`, e.g. Bucketty's) and list every upcoming live music gig
   exactly as written: date, time, acts, price. Also check, each week:
   - https://www.pittwateronlinenews.com/events-in-sydney.php (Avalon Bowlo, Pittwater venues)
   - https://allevents.in/mona-vale/music
   - a web search for new Northern Beaches gig listings (Manly, Dee Why, Brookvale, Avalon, Mona Vale, Newport).
   Skip trivia, comedy, markets, karaoke, kids' shows, sport, and listings that name no act.
3. **Update the CSVs.** Append new gigs to `db/seed/gigs.csv` (one row per act; acts at the same show share
   date, venue and `event`; ISO dates; `source` = the page it came from). Never guess a year or fix a weekday:
   if the weekday doesn't match the date, leave `date` blank and explain in `about`. Add new venues to
   `venues.csv` (`fetch_method=instagram` when there's no web listing). Don't edit rows for past dates.
   **Genres:** every new act needs a line in `db/seed/artist_genres.csv` (`artist,genres,basis`). Use the venue's
   blurb first, then a quick web search for the act; pick one or two keys from `pipeline/tourdates/genres.py`
   (`rock|indie|covers|folk|blues|soul|jazz|country|electronic|hiphop|reggae|choir|shows`, `|`-separated) and
   set `basis` to `listing`, `web`, `known`, `venue` or `bill` (a guess from the rest of the bill). If you can't
   tell, leave it out: `tourdates seed` falls back to keywords, then the bill, then the venue's usual genre.
   Fix any earlier guess that this week's research proves wrong.
4. **Load into Neon.**
   - Re-create the local DB and `tourdates seed` again.
   - Query Neon for existing slugs (SQL in the docstring of `tools/neon_delta.py`), save as JSON,
     run `python3 tools/neon_delta.py slugs.json`, and execute the statements in `/tmp/delta.json`
     with `run_sql_transaction`, in order. They only insert what's missing (plus a genre resync for artists).
   - Gigs that have **disappeared**: for each upcoming Neon gig whose source page you read successfully this week
     and that no longer lists it, `UPDATE events SET missing_streak = missing_streak + 1 WHERE slug = …`;
     when `missing_streak` reaches 2, also set `status='removed', publish_state='held'`. Gigs still listed:
     `missing_streak = 0, last_seen_at = now(), last_checked_at = now()`.
   - Finally `UPDATE sources SET last_fetched_at = now(), last_ok_at = now()` for the sources you read.
5. **Publish.** Commit the CSV changes and push to `main` (Vercel rebuilds automatically). If pushing isn't
   possible, redeploy the latest production deployment with the Vercel connector instead.
6. **Check** the live home page shows the new gigs, then report: gigs added, gigs taken down, new venues,
   anything odd (date/weekday mismatches, conflicting prices).
