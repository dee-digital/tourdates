import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd, Stat } from "@/components/Chrome";
import { GigListFlat } from "@/components/GigList";
import { InstagramPost, SpotifyArtist, YouTubeLite } from "@/components/Embeds";
import { artistLd, breadcrumbLd } from "@/lib/jsonld";
import { getArtist, listArtists, pastGigs, upcomingGigs, type Member, type Profile } from "@/lib/queries";
import { genre } from "@/lib/genres";
import { coverage, liveRegions } from "@/lib/regions";
import { clock, hostOf, longDate, shortDate, timeRange, todaySydney } from "@/lib/format";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await listArtists()).filter((a) => a.upcoming > 0).map((a) => ({ slug: a.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const data = await getArtist(slug);
  if (!data) return {};
  const next = (await upcomingGigs({ artist: slug, limit: 1 }))[0];
  const { artist, stats } = data;
  const where = coverage(await liveRegions());
  return {
    title: `${artist.name} tour dates and gigs`,
    description: next
      ? `${artist.name}'s next gig is ${shortDate(next.event_date)} at ${next.venue_name}, ${next.suburb}. ` +
        `${stats.upcoming} upcoming date${stats.upcoming === 1 ? "" : "s"} ${where}, with times and entry.`
      : `Gigs ${artist.name} has played ${where}, and where to find them online.`,
    alternates: { canonical: `/artists/${artist.slug}` },
  };
}

export default async function ArtistPage({ params }: Props) {
  const slug = (await params).slug;
  const data = await getArtist(slug);
  if (!data) notFound();
  const { artist, media, stats, billedWith, venues, members, alsoIn } = data;
  const [upcoming, past] = await Promise.all([upcomingGigs({ artist: slug }), pastGigs({ artist: slug })]);
  if (!upcoming.length && !past.length) notFound();
  const next = upcoming[0];
  const videos = media.filter((m) => m.kind === "youtube_video").slice(0, 3);
  const posts = media.filter((m) => m.kind === "instagram_post").slice(0, 3);
  const other = media.filter((m) => m.kind === "bandcamp" || m.kind === "soundcloud");
  const homeSuburb = venues[0]?.suburb;
  const enough = stats.total >= 3; // patterns from one or two gigs would mislead

  return (
    <main className="wrap">
      <JsonLd data={[artistLd(artist, upcoming, media, members),
        breadcrumbLd([{ name: "Artists", path: "/artists" }, { name: artist.name, path: `/artists/${artist.slug}` }])]} />
      <Crumbs items={[{ name: "Artists", path: "/artists" }, { name: artist.name }]} />

      <section className="hero">
        <div className="copy">
          <p className="kicker accent">
            {(artist.genre_keys ?? []).map((k) => genre(k)).filter((g) => g !== undefined).map((g) => (
              <span key={g.key}><Link href={`/genres/${g.slug}`}>{g.label}</Link> · </span>
            ))}
            {[...new Set([...upcoming, ...past].map((x) => x.region_name).filter(Boolean))].join(" & ") || "Live"} gigs
          </p>
          <h1 className="display">{artist.name}</h1>
          {artist.bio && (
            <p className="lede">
              {artist.bio}
              {artist.bio_source && (
                <>
                  {" "}
                  <a className="bio-src" href={artist.bio_source} target="_blank" rel="noopener nofollow">Source</a>
                </>
              )}
            </p>
          )}
          <div className="actions">
            {artist.website && <a className="btn" href={artist.website} target="_blank" rel="noopener">Official website</a>}
            {artist.instagram && (
              <a className="btn ghost" href={`https://www.instagram.com/${artist.instagram}/`} target="_blank" rel="noopener">@{artist.instagram}</a>
            )}
            {artist.spotify_artist_id && (
              <a className="btn ghost" href={`https://open.spotify.com/artist/${artist.spotify_artist_id}`} target="_blank" rel="noopener">Spotify</a>
            )}
            {artist.youtube_channel_id && (
              <a className="btn ghost" href={`https://www.youtube.com/channel/${artist.youtube_channel_id}`} target="_blank" rel="noopener">YouTube</a>
            )}
          </div>
        </div>
        {next ? (
          <Link className="next-card" href={`/gigs/${next.slug}`}>
            <span className="kicker">Next gig</span>
            <span className="big">{shortDate(next.event_date)}</span>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{next.venue_name}, {next.suburb}</span>
            {next.title !== artist.name && <span className="muted">{next.title}</span>}
            <span className="muted">
              {[timeRange(next.start_time, next.end_time), next.is_free ? "Free" : next.entry_text].filter(Boolean).join(" · ") ||
                "Time and entry: not listed yet"}
            </span>
          </Link>
        ) : (
          <div className="next-card"><span className="kicker">Next gig</span><span className="big">None listed</span>
            <span className="muted">We check venue listings every week and will add the next one when it appears.</span></div>
        )}
      </section>

      <section aria-labelledby="nums" className="stack">
        <h2 id="nums" className="sr">{artist.name} by the numbers</h2>
        <div className="stats">
          <Stat value={stats.upcoming} label="Upcoming gigs" accent />
          <Stat value={stats.venues} label={`Venue${stats.venues === 1 ? "" : "s"} played`} />
          {enough && stats.top_weekday && <Stat value={stats.top_weekday.slice(0, 3)} label="Night they play most" />}
          {enough && stats.usual_start && <Stat value={clock(stats.usual_start)} label="Usual start time" />}
          {enough && stats.free_share !== null && <Stat value={`${stats.free_share}%`} label="Of their gigs are free" />}
        </div>
        <p className="src">
          Worked out from {stats.total} gig{stats.total === 1 ? "" : "s"} we&apos;ve found
          {stats.first_seen && stats.first_seen < todaySydney() ? ` since ${longDate(stats.first_seen)}` : ""}.
        </p>
      </section>

      {artist.profile && <About name={artist.name} profile={artist.profile} />}

      <div className="grid-2">
        <section aria-labelledby="dates" className="card stack">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="dates" className="h2">Tour dates</h2>
            <p className="src">From venue websites, ticketing pages and Instagram, checked weekly</p>
          </div>
          {upcoming.length ? <GigListFlat gigs={upcoming} /> : <p className="src">No upcoming gigs listed.</p>}
          {past.length > 0 && (
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Past gigs ({past.length})</summary>
              <GigListFlat gigs={past} />
            </details>
          )}
        </section>

        <div className="stack" style={{ gap: 24 }}>
          {alsoIn.length > 0 && (
            <section aria-labelledby="alsoin" className="card stack">
              <h2 id="alsoin" className="h2">Also plays in</h2>
              <ul className="members">
                {alsoIn.map((b) => (
                  <li key={b.slug}><Link href={`/artists/${b.slug}`}>{b.name}</Link>{b.role && <span className="role">{b.role}</span>}</li>
                ))}
              </ul>
              <p className="src"><Link href={`/musicians/${alsoIn[0].musician}`}>Every band and gig for {artist.name}</Link></p>
            </section>
          )}
          {alsoIn.length > 0 ? null : members.length > 0
            ? <Members name={artist.name} slug={artist.slug} members={members} />
            : !isDj(artist.genre_keys) && (
              <section aria-labelledby="members" className="card stack">
                <div className="stack" style={{ gap: 4 }}>
                  <h2 id="members" className="h2">Who&apos;s in the band?</h2>
                  <p className="src">We haven&apos;t found a published line-up for {artist.name} yet.</p>
                </div>
                <LineupForm slug={artist.slug} name={artist.name} open />
              </section>
            )}
          {venues.length > 0 && (
            <section aria-labelledby="venues" className="card stack">
              <h2 id="venues" className="h2">Where they play</h2>
              <div className="chips">
                {venues.map((v) => (
                  <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name}<small>{v.gigs}</small></Link>
                ))}
              </div>
              {homeSuburb && <p className="src">Most often in {homeSuburb}</p>}
            </section>
          )}
          {billedWith.length > 0 && (
            <section aria-labelledby="with" className="card stack">
              <div className="stack" style={{ gap: 4 }}>
                <h2 id="with" className="h2">Often on the bill with</h2>
                <p className="src">Linked automatically from shared lineups</p>
              </div>
              <div className="chips">
                {billedWith.map((a) => <Link key={a.slug} className="chip" href={`/artists/${a.slug}`}>{a.name}</Link>)}
              </div>
            </section>
          )}
          {(artist.website || other.length > 0) && (
            <section aria-labelledby="links" className="card stack">
              <h2 id="links" className="h2">Find {artist.name} online</h2>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 15 }}>
                {artist.website && <li>Website: <a href={artist.website} target="_blank" rel="noopener">{hostOf(artist.website)}</a></li>}
                {other.map((m) => (
                  <li key={m.external_id}>{m.kind === "bandcamp" ? "Bandcamp" : "SoundCloud"}: <a href={m.external_id} target="_blank" rel="noopener">{hostOf(m.external_id)}</a></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {(videos.length > 0 || artist.spotify_artist_id) && (
        <section aria-labelledby="watch" className="card stack">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="watch" className="h2">Watch and listen</h2>
            <p className="src">Embedded from {artist.name}&apos;s own channels</p>
          </div>
          <div className="grid-2">
            {videos.map((v) => <YouTubeLite key={v.external_id} id={v.external_id} title={v.title ?? artist.name} />)}
            {artist.spotify_artist_id && <SpotifyArtist id={artist.spotify_artist_id} name={artist.name} />}
          </div>
        </section>
      )}

      {posts.length > 0 && (
        <section aria-labelledby="ig" className="card stack">
          <h2 id="ig" className="h2">On Instagram</h2>
          <div className="ig-grid">{posts.map((p) => <InstagramPost key={p.external_id} shortcode={p.external_id} />)}</div>
        </section>
      )}
    </main>
  );
}

function Members({ name, slug, members }: { name: string; slug: string; members: Member[] }) {
  const sources = [...new Set(members.map((m) => m.source).filter((x): x is string => !!x))];
  return (
    <section aria-labelledby="members" className="card stack">
      <div className="stack" style={{ gap: 4 }}>
        <h2 id="members" className="h2">{members.length === 1 ? "Who\u2019s in the band" : "Band members"}</h2>
        <p className="src">
          {sources.length ? (
            <>Line-up as published on{" "}
              {sources.map((u, i) => (
                <span key={u}>{i > 0 && (i === sources.length - 1 ? " and " : ", ")}
                  <a href={u} target="_blank" rel="noopener nofollow">{hostOf(u)}</a></span>
              ))}
              {members.length === 1 && `. The rest of ${name} aren\u2019t named there yet`}
            </>
          ) : <>As named in the act&apos;s billing</>}
        </p>
      </div>
      <ul className="members">
        {members.map((m) => (
          <li key={m.slug}>
            <Link href={`/musicians/${m.slug}`}>{m.name}</Link>
            {m.role && <span className="role">{m.role}</span>}
            {m.other_bands.length > 0 && (
              <span className="also">Also in{" "}
                {m.other_bands.map((b, i) => (
                  <span key={b.slug}>{i > 0 && (i === m.other_bands.length - 1 ? " and " : ", ")}
                    <Link href={`/artists/${b.slug}`}>{b.name}</Link></span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <LineupForm slug={slug} name={name} />
    </section>
  );
}

/** The researched About section: the story on the left, facts at a glance on the right. */
function About({ name, profile }: { name: string; profile: Profile }) {
  const { about, facts = [], records = [], known_for: songs = [], sources, checked } = profile;
  const month = checked ? new Date(`${checked}T00:00:00`).toLocaleDateString("en-AU", { month: "long", year: "numeric" }) : null;
  return (
    <section aria-labelledby="about" className="card about">
      <div className="about-story">
        <h2 id="about" className="h2">About {name}</h2>
        {about.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <aside className="about-facts" aria-label={`${name} at a glance`}>
        {facts.length > 0 && (
          <dl className="glance">
            {facts.map((f) => (
              <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
            ))}
          </dl>
        )}
        {records.length > 0 && (
          <div className="stack" style={{ gap: 10 }}>
            <h3 className="kicker">Records</h3>
            <ol className="records">
              {records.map((r) => (
                <li key={`${r.title}-${r.year ?? ""}`}>
                  <span className="yr">{r.year ?? ""}</span>
                  <span><b>{r.title}</b>{r.kind && <small>{r.kind}</small>}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {songs.length > 0 && (
          <div className="stack" style={{ gap: 10 }}>
            <h3 className="kicker">Start with</h3>
            <ul className="songs">{songs.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        )}
      </aside>
      <p className="src about-src">
        Researched from{" "}
        {sources.map((u, i) => (
          <span key={u}>{i > 0 && (i === sources.length - 1 ? " and " : ", ")}
            <a href={u} target="_blank" rel="noopener nofollow">{hostOf(u)}</a></span>
        ))}
        {month && `. Last checked ${month}`}.
      </p>
    </section>
  );
}

/** DJs and electronic acts don't have a band line-up to ask about. */
function isDj(keys: string[] | null) {
  return !!keys?.length && keys.every((k) => k === "electronic");
}

function LineupForm({ slug, name, open = false }: { slug: string; name: string; open?: boolean }) {
  return (
    <>
      <p id="lineup-sent" className="sent">Thanks. We&apos;ll check it and add it at the next weekly update.</p>
      <details className="report">
        <summary>{open ? `In ${name}, or manage them? Send us the line-up` : "Line-up changed? Tell us"}</summary>
        <form method="post" action="/api/lineup">
          <input type="hidden" name="artist" value={slug} />
          <label htmlFor="lineup">One person per line, with what they play</label>
          <textarea id="lineup" name="lineup" required maxLength={1500} placeholder={"Sam Smith, vocals and guitar\nAlex Jones, drums"} />
          <label htmlFor="relation">You are</label>
          <select id="relation" name="relation" required defaultValue="">
            <option value="" disabled>Choose one</option>
            <option value="member">In the band</option>
            <option value="manager">Their manager or agent</option>
            <option value="fan">A fan</option>
          </select>
          <label htmlFor="contact">Email or phone, so we can confirm (never shown)</label>
          <input id="contact" name="contact" type="text" maxLength={200} autoComplete="email" />
          <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <button className="btn dark" type="submit">Send line-up</button>
          <p className="src">We check every line-up before it goes on the site. Only names and instruments are shown.</p>
        </form>
      </details>
    </>
  );
}
