"use client";

import Link from "@/components/Link";
import { useEffect, useMemo, useState } from "react";
import type { ArtistDate, ArtistListing } from "@/lib/queries";
import type { Zone } from "@/lib/regions";
import { shortDate } from "@/lib/format";
import { GENRES, type GenreKey, genre as genreOf, isGenreKey } from "@/lib/genres";
import { addDays, inZone, sydneyNow, weekendRange } from "./GigBrowser";

type When = "all" | "weekend" | "week";

const WHEN: { key: When; label: string }[] = [
  { key: "all", label: "Any time" },
  { key: "weekend", label: "This weekend" },
  { key: "week", label: "Next 7 days" },
];

function inWhen(d: string, when: When, today: string): boolean {
  if (d < today) return false;
  if (when === "weekend") { const [a, b] = weekendRange(today); return d >= a && d <= b; }
  if (when === "week") return d <= addDays(today, 6);
  return true;
}

/** Lower case with accents and punctuation stripped, so "beyonce" finds "Beyoncé" and "ac dc" finds "AC/DC". */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function ArtistRow({ a, dates }: { a: ArtistListing; dates?: ArtistDate[] }) {
  return (
    <li className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
      <span className="what"><Link className="t" href={`/artists/${a.slug}`}>{a.name}</Link></span>
      <span className="entry">
        {dates
          ? `Next: ${shortDate(dates[0].d)}${dates.length > 1 ? ` · ${dates.length} dates` : ""}`
          : a.last_date ? `Last: ${shortDate(a.last_date)}` : ""}
      </span>
    </li>
  );
}

export default function ArtistBrowser({
  artists, recent, zones = [], today: serverToday,
}: { artists: ArtistListing[]; recent: ArtistListing[]; zones?: Zone[]; today: string }) {
  const [when, setWhen] = useState<When>("all");
  const [area, setArea] = useState<string | null>(null);
  const [free, setFree] = useState(false);
  const [originals, setOriginals] = useState(false);
  const [genre, setGenre] = useState<GenreKey | null>(null);
  const [q, setQ] = useState("");
  const [today, setToday] = useState(serverToday);
  const [ready, setReady] = useState(false);

  // After the first render (which matches the server), apply the link's filters and the real date.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const w = p.get("when") as When | null;
    if (w && WHEN.some((x) => x.key === w)) setWhen(w);
    const a = p.get("area");
    if (a && zones.some((x) => x.key === a)) setArea(a);
    if (p.get("free") === "1") setFree(true);
    if (p.get("originals") === "1") setOriginals(true);
    const g = p.get("genre");
    if (isGenreKey(g)) setGenre(g);
    setQ(p.get("q") ?? "");
    setToday(sydneyNow().today);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams();
    if (when !== "all") p.set("when", when);
    if (area) p.set("area", area);
    if (free) p.set("free", "1");
    if (originals) p.set("originals", "1");
    if (genre) p.set("genre", genre);
    if (q.trim()) p.set("q", q.trim());
    const qs = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [when, area, free, originals, genre, q, ready]);

  const needle = fold(q);
  const zone = zones.find((z) => z.key === area);
  const actOk = (a: ArtistListing) =>
    (!originals || !a.genres.includes("covers")) && (!needle || fold(a.name).includes(needle));

  // Each act with only the dates that pass the date, area and entry filters; acts left with none drop out.
  // Genre is applied after, so each genre chip can show how many acts it would leave.
  const unGenred = useMemo(() => {
    const out: { a: ArtistListing; dates: ArtistDate[] }[] = [];
    for (const a of artists) {
      if (!actOk(a)) continue;
      const dates = a.dates.filter((d) => inWhen(d.d, when, today) && (!zone || inZone(d, zone)) && (!free || d.free));
      if (dates.length) out.push({ a, dates });
    }
    return out;
  }, [artists, when, today, zone, free, originals, needle]);

  const genreCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { a } of unGenred) for (const k of a.genres) counts.set(k, (counts.get(k) ?? 0) + 1);
    return counts;
  }, [unGenred]);
  const genreChips = GENRES.filter((x) => artists.some((a) => a.genres.includes(x.key)));

  const shown = useMemo(
    () => (genre ? unGenred.filter(({ a }) => a.genres.includes(genre)) : unGenred)
      .slice().sort((x, y) => y.dates.length - x.dates.length || x.a.name.localeCompare(y.a.name)),
    [unGenred, genre],
  );

  // Acts with nothing coming up only answer to the name, genre and originals filters.
  const dateFiltered = when !== "all" || area !== null || free;
  const recentShown = dateFiltered ? [] : recent.filter((a) => actOk(a) && (!genre || a.genres.includes(genre)));
  const anyFilter = dateFiltered || originals || genre !== null || needle !== "";

  const clear = () => { setWhen("all"); setArea(null); setFree(false); setOriginals(false); setGenre(null); setQ(""); };

  const label = WHEN.find((w) => w.key === when)!.label.toLowerCase();
  const summary = [
    when === "weekend" ? `playing ${label}` : when === "week" ? "playing in the next 7 days" : "with gigs coming up",
    area ? `in ${zone?.label ?? ""}` : "",
  ].filter(Boolean).join(" ")
    + (genre ? `, ${genreOf(genre)!.label}` : "")
    + (originals ? ", originals only" : "")
    + (free ? ", free entry" : "")
    + (needle ? `, matching “${q.trim()}”` : "");

  return (
    <div className="browser">
      <div className="filters" role="group" aria-label="Filter artists">
        <div className="frow">
          <div className="chip-row">
            {WHEN.map((w) => (
              <button key={w.key} type="button" className="fchip" aria-pressed={when === w.key} onClick={() => setWhen(w.key)}>
                {w.label}
              </button>
            ))}
          </div>
          <label className="afind">
            <span className="sr-only">Filter acts by name</span>
            <input type="search" placeholder="Filter acts by name…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <div className="chip-row">
          {zones.map((a) => (
            <button key={a.key} type="button" className="fchip soft" title={a.hint} aria-pressed={area === a.key}
              onClick={() => setArea(area === a.key ? null : a.key)}>
              {a.label}
            </button>
          ))}
          <button type="button" className="fchip soft" aria-pressed={free} onClick={() => setFree(!free)}>Free entry</button>
          <button type="button" className="fchip soft" aria-pressed={originals} title="Hide covers, tribute and party bands"
            onClick={() => setOriginals(!originals)}>Originals only</button>
        </div>
      </div>
      {genreChips.length > 1 && (
        <div className="chip-row genres" role="group" aria-label="Genre">
          <button type="button" className="fchip soft" aria-pressed={genre === null} onClick={() => setGenre(null)}>
            Any genre
          </button>
          {genreChips.map((x) => {
            const n = genreCounts.get(x.key) ?? 0;
            return (
              <button key={x.key} type="button" className={`fchip soft${n === 0 ? " none" : ""}`}
                aria-pressed={genre === x.key} title={`${x.label}: ${x.about}`}
                onClick={() => setGenre(genre === x.key ? null : x.key)}>
                {x.short}<small>{n}</small>
              </button>
            );
          })}
        </div>
      )}

      <div className="count-row">
        <p className="count" aria-live="polite">
          {shown.length} act{shown.length === 1 ? "" : "s"} {summary}
        </p>
        {anyFilter && <button type="button" className="clear-btn" onClick={clear}>Clear filters</button>}
      </div>

      <section className="card">
        {shown.length ? (
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {shown.map(({ a, dates }) => <ArtistRow key={a.slug} a={a} dates={dates} />)}
          </ol>
        ) : (
          <p className="count">
            {needle && recentShown.length
              ? "No gigs listed for that name right now. They've played recently, see below."
              : <>No acts match those filters. <button type="button" className="linkish" onClick={clear}>Clear them</button> to see everyone.</>}
          </p>
        )}
      </section>

      {recentShown.length > 0 && (
        // Opens by itself when a name search only finds acts in here.
        <details className="card recent" open={needle !== "" && shown.length === 0 ? true : undefined}>
          <summary>Played recently, nothing new listed yet <small>{recentShown.length}</small></summary>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {recentShown.map((a) => <ArtistRow key={a.slug} a={a} />)}
          </ol>
        </details>
      )}
    </div>
  );
}
