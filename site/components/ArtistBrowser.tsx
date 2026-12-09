"use client";

import Link from "@/components/Link";
import { Fragment, useEffect, useMemo, useState } from "react";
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

type Sort = "soon" | "az" | "most" | "new";

const SORTS: { key: Sort; label: string }[] = [
  { key: "soon", label: "Playing soonest" },
  { key: "az", label: "A–Z" },
  { key: "most", label: "Most gigs coming up" },
  { key: "new", label: "New to the site" },
];

const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** "A" to "Z", or "#" for names that start with a number or symbol. */
function letterOf(name: string): string {
  const c = fold(name).charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

const byName = (x: ArtistListing, y: ArtistListing) =>
  x.name.localeCompare(y.name, "en-AU", { sensitivity: "base", numeric: true });

type Row = { a: ArtistListing; dates: ArtistDate[] };

const COMPARE: Record<Sort, (x: Row, y: Row) => number> = {
  soon: (x, y) => x.dates[0].d.localeCompare(y.dates[0].d) || y.dates.length - x.dates.length || byName(x.a, y.a),
  az: (x, y) => byName(x.a, y.a),
  most: (x, y) => y.dates.length - x.dates.length || x.dates[0].d.localeCompare(y.dates[0].d) || byName(x.a, y.a),
  new: (x, y) => y.a.added.localeCompare(x.a.added) || x.dates[0].d.localeCompare(y.dates[0].d) || byName(x.a, y.a),
};

/** "3 Dec" */
function dayMonth(iso: string): string {
  return shortDate(iso).split(" ").slice(1).join(" ");
}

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

function ArtistRow({ a, dates, showAdded }: { a: ArtistListing; dates?: ArtistDate[]; showAdded?: boolean }) {
  return (
    <li className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
      <span className="what">
        <Link className="t" href={`/artists/${a.slug}`}>{a.name}</Link>
        {showAdded && <span className="where">First listed {dayMonth(a.added)}</span>}
      </span>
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
  const [sort, setSort] = useState<Sort>("soon");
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
    const so = p.get("sort") as Sort | null;
    if (so && SORTS.some((x) => x.key === so)) setSort(so);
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
    if (sort !== "soon") p.set("sort", sort);
    const qs = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [when, area, free, originals, genre, q, sort, ready]);

  const needle = fold(q);
  const zone = zones.find((z) => z.key === area);
  const actOk = (a: ArtistListing) =>
    (!originals || !a.genres.includes("covers")) && (!needle || fold(a.name).includes(needle));

  // Each act with only the dates that pass the date, area and entry filters; acts left with none drop out.
  // Genre is applied after, so each genre chip can show how many acts it would leave.
  const unGenred = useMemo(() => {
    const out: Row[] = [];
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
      .slice().sort(COMPARE[sort]),
    [unGenred, genre, sort],
  );
  // A–Z: the letters that have acts, for the jump bar and the headings in the list.
  const letters = useMemo(() => new Set(shown.map(({ a }) => letterOf(a.name))), [shown]);
  const jump = (l: string) => document.getElementById(`letter-${l === "#" ? "num" : l}`)?.scrollIntoView({ block: "start" });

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
        {sort === "az" && shown.length > 0 && (
          <nav className="az-bar" aria-label="Jump to letter">
            {LETTERS.map((l) => (
              <button key={l} type="button" disabled={!letters.has(l)} onClick={() => jump(l)}
                aria-label={l === "#" ? "Numbers and symbols" : l}>{l}</button>
            ))}
          </nav>
        )}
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
        <div className="count-tools">
          {anyFilter && <button type="button" className="clear-btn" onClick={clear}>Clear filters</button>}
          <label className="sort">
            <span>Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {SORTS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </label>
        </div>
      </div>


      <section className="card">
        {shown.length ? (
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {shown.map(({ a, dates }, i) => {
              const l = letterOf(a.name);
              const head = sort === "az" && (i === 0 || letterOf(shown[i - 1].a.name) !== l);
              return (
                <Fragment key={a.slug}>
                  {head && <li className="az-head" id={`letter-${l === "#" ? "num" : l}`}>{l}</li>}
                  <ArtistRow a={a} dates={dates} showAdded={sort === "new"} />
                </Fragment>
              );
            })}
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
