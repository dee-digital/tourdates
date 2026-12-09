"use client";

import Link from "@/components/Link";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { ArtistListing } from "@/lib/queries";
import { shortDate } from "@/lib/format";
import { GENRES, type GenreKey, genre as genreOf, isGenreKey } from "@/lib/genres";
import { sydneyNow } from "./GigBrowser";

/** Whether to show everyone, only acts with gigs listed, or only acts without. */
type Status = "all" | "upcoming" | "none";

const STATUSES: { key: Status; label: string }[] = [
  { key: "all", label: "All artists" },
  { key: "upcoming", label: "Gigs coming up" },
  { key: "none", label: "No gigs listed" },
];

type Sort = "az" | "soon" | "most" | "new";

const SORTS: { key: Sort; label: string }[] = [
  { key: "az", label: "A–Z" },
  { key: "soon", label: "Playing soonest" },
  { key: "most", label: "Most gigs coming up" },
  { key: "new", label: "New to the site" },
];

const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** Lower case with accents and punctuation stripped, so "beyonce" finds "Beyoncé" and "ac dc" finds "AC/DC". */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** "A" to "Z", or "#" for names that start with a number or symbol. */
function letterOf(name: string): string {
  const c = fold(name).charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

/** An act with only the dates that haven't passed yet (the page can be up to an hour old). */
type Row = { a: ArtistListing; dates: string[] };

const byName = (x: Row, y: Row) => x.a.name.localeCompare(y.a.name, "en-AU", { sensitivity: "base", numeric: true });
/** Acts with gigs before those without; among those without, the most recently seen first. */
const byNextThenLast = (x: Row, y: Row) => {
  if (x.dates.length && y.dates.length) return x.dates[0].localeCompare(y.dates[0]);
  if (x.dates.length !== y.dates.length) return x.dates.length ? -1 : 1;
  return (y.a.last_date ?? "").localeCompare(x.a.last_date ?? "");
};

const COMPARE: Record<Sort, (x: Row, y: Row) => number> = {
  az: byName,
  soon: (x, y) => byNextThenLast(x, y) || y.dates.length - x.dates.length || byName(x, y),
  most: (x, y) => y.dates.length - x.dates.length || byNextThenLast(x, y) || byName(x, y),
  new: (x, y) => y.a.added.localeCompare(x.a.added) || byNextThenLast(x, y) || byName(x, y),
};

/** "3 Dec" */
function dayMonth(iso: string): string {
  return shortDate(iso).split(" ").slice(1).join(" ");
}

function ArtistRow({ a, dates, showAdded }: Row & { showAdded: boolean }) {
  return (
    <li className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
      <span className="what">
        <Link className="t" href={`/artists/${a.slug}`}>{a.name}</Link>
        {showAdded && <span className="where">First listed {dayMonth(a.added)}</span>}
      </span>
      {dates.length ? (
        <span className="entry">Next: {shortDate(dates[0])}{dates.length > 1 ? ` · ${dates.length} dates` : ""}</span>
      ) : (
        <span className="entry past">{a.last_date ? `Last played ${shortDate(a.last_date)}` : "No gigs listed"}</span>
      )}
    </li>
  );
}

export default function ArtistBrowser({ artists, today: serverToday }: { artists: ArtistListing[]; today: string }) {
  const [status, setStatus] = useState<Status>("all");
  const [genre, setGenre] = useState<GenreKey | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("az");
  const [today, setToday] = useState(serverToday);
  const [ready, setReady] = useState(false);

  // After the first render (which matches the server), apply the link's filters and the real date.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const st = p.get("gigs") as Status | null;
    if (st && STATUSES.some((x) => x.key === st)) setStatus(st);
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
    if (status !== "all") p.set("gigs", status);
    if (genre) p.set("genre", genre);
    if (q.trim()) p.set("q", q.trim());
    if (sort !== "az") p.set("sort", sort);
    const qs = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [status, genre, q, sort, ready]);

  const rows = useMemo<Row[]>(
    () => artists.map((a) => ({ a, dates: a.dates.filter((d) => d >= today) })),
    [artists, today],
  );

  // The name narrows everything, including the counts on the other filters.
  const needle = fold(q);
  const named = useMemo(() => (needle ? rows.filter(({ a }) => fold(a.name).includes(needle)) : rows), [rows, needle]);
  const inStatus = (r: Row, s: Status) => s === "all" || (s === "upcoming" ? r.dates.length > 0 : r.dates.length === 0);

  // Each chip's count is what you'd get by picking it, given the other filters.
  const statusCounts = useMemo(() => {
    const pool = genre ? named.filter(({ a }) => a.genres.includes(genre)) : named;
    return Object.fromEntries(STATUSES.map((s) => [s.key, pool.filter((r) => inStatus(r, s.key)).length])) as Record<Status, number>;
  }, [named, genre]);
  const unGenred = useMemo(() => named.filter((r) => inStatus(r, status)), [named, status]);
  const genreCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { a } of unGenred) for (const k of a.genres) counts.set(k, (counts.get(k) ?? 0) + 1);
    return counts;
  }, [unGenred]);
  const genreChips = GENRES.filter((x) => artists.some((a) => a.genres.includes(x.key)));

  const shown = useMemo(
    () => (genre ? unGenred.filter(({ a }) => a.genres.includes(genre)) : unGenred).slice().sort(COMPARE[sort]),
    [unGenred, genre, sort],
  );
  // A–Z: the letters that have acts, for the jump bar and the headings in the list.
  const letters = useMemo(() => new Set(shown.map(({ a }) => letterOf(a.name))), [shown]);
  const jump = (l: string) => document.getElementById(`letter-${l === "#" ? "num" : l}`)?.scrollIntoView({ block: "start" });

  const anyFilter = status !== "all" || genre !== null || needle !== "";
  const clear = () => { setStatus("all"); setGenre(null); setQ(""); };

  const summary = (status === "upcoming" ? " with gigs coming up" : status === "none" ? " with no gigs listed" : "")
    + (genre ? `, ${genreOf(genre)!.label}` : "")
    + (needle ? `, matching “${q.trim()}”` : "");

  return (
    <div className="browser">
      <div className="filters" role="group" aria-label="Filter artists">
        <div className="frow">
          <div className="chip-row">
            {STATUSES.map((s) => (
              <button key={s.key} type="button" className="fchip" aria-pressed={status === s.key} onClick={() => setStatus(s.key)}>
                {s.label}<small>{statusCounts[s.key]}</small>
              </button>
            ))}
          </div>
          <label className="afind">
            <span className="sr-only">Find an artist by name</span>
            <input type="search" placeholder="Find an artist…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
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
          {shown.length} artist{shown.length === 1 ? "" : "s"}{summary}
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
            {shown.map((r, i) => {
              const l = letterOf(r.a.name);
              const head = sort === "az" && (i === 0 || letterOf(shown[i - 1].a.name) !== l);
              return (
                <Fragment key={r.a.slug}>
                  {head && <li className="az-head" id={`letter-${l === "#" ? "num" : l}`}>{l}</li>}
                  <ArtistRow {...r} showAdded={sort === "new"} />
                </Fragment>
              );
            })}
          </ol>
        ) : (
          <p className="count">
            {needle ? "We haven't listed anyone by that name yet. " : "No artists match those filters. "}
            <button type="button" className="linkish" onClick={clear}>Clear filters</button>
          </p>
        )}
      </section>
    </div>
  );
}
