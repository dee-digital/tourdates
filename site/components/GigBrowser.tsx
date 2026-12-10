"use client";

import Link from "@/components/Link";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Gig } from "@/lib/queries";
import { headline, isOnNow, isOver } from "@/lib/gigview";
import type { Zone } from "@/lib/regions";
import { longDate, timeRange } from "@/lib/format";
import { GENRES, type GenreKey, genre as genreOf, isGenreKey } from "@/lib/genres";
import { GigRow, groupByDay } from "./GigList";
import SponsorCard from "./SponsorCard";
import SponsorRail from "./SponsorRail";
import { SPONSOR } from "@/lib/sponsor";

type When = "tonight" | "tomorrow" | "weekend" | "nextweekend" | "week" | "all";

const WHEN: { key: When; label: string }[] = [
  { key: "tonight", label: "Tonight" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "weekend", label: "This weekend" },
  { key: "nextweekend", label: "Next weekend" },
  { key: "week", label: "Next 7 days" },
  { key: "all", label: "All dates" },
];

const TZ = "Australia/Sydney";

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function weekday(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
}

/** Friday to Sunday: this one if we're in it, otherwise the next. */
export function weekendRange(today: string): [string, string] {
  const wd = weekday(today);
  if (wd === 5 || wd === 6 || wd === 0) {
    const toSunday = wd === 0 ? 0 : 7 - wd;
    return [today, addDays(today, toSunday)];
  }
  const toFriday = 5 - wd;
  return [addDays(today, toFriday), addDays(today, toFriday + 2)];
}

/** The Friday to Sunday after this weekend's. */
function nextWeekendRange(today: string): [string, string] {
  return weekendRange(addDays(weekendRange(today)[1], 1));
}

/** "Fri 11 – Sun 13 Dec" (or across months, "Fri 30 Jan – Sun 1 Feb"). */
function rangeLabel([a, b]: [string, string]): string {
  const f = (iso: string, month: boolean) => new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC", weekday: "short", day: "numeric", ...(month ? { month: "short" } : {}),
  }).format(new Date(`${iso}T12:00:00Z`)).replace(",", "");
  if (a === b) return f(b, true); // Sunday: just today
  return `${f(a, a.slice(5, 7) !== b.slice(5, 7))} \u2013 ${f(b, true)}`;
}

function inWhen(g: Gig, when: When, today: string): boolean {
  if (!g.event_date) return when === "all";
  const d = g.event_date;
  switch (when) {
    case "tonight": return d === today;
    case "tomorrow": return d === addDays(today, 1);
    case "weekend": { const [a, b] = weekendRange(today); return d >= a && d <= b; }
    case "nextweekend": { const [a, b] = nextWeekendRange(today); return d >= a && d <= b; }
    case "week": return d >= today && d <= addDays(today, 6);
    default: return true;
  }
}

export function sydneyNow(): { today: string; minutes: number } {
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
  const parts = new Intl.DateTimeFormat("en-AU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return { today, minutes: h * 60 + m };
}

/** Whether a gig (or anything with a suburb and region) is in an area chip's patch. */
export function inZone(g: { suburb: string; region_slug: string | null }, z: Zone): boolean {
  if (z.region) return g.region_slug === z.region;
  const suburb = g.suburb.trim().toLowerCase();
  return (z.suburbs ?? []).some((s) => s.toLowerCase() === suburb);
}

export default function GigBrowser({
  gigs, today: serverToday, initialWhen, showTonight, zones = [], mapHref,
}: { gigs: Gig[]; today: string; initialWhen: When; showTonight?: boolean; zones?: Zone[];
     /** Where a "View map" button beside the gig count should go (the venues map). */
     mapHref?: string }) {
  const [when, setWhen] = useState<When>(initialWhen);
  const [area, setArea] = useState<string | null>(null);
  const [free, setFree] = useState(false);
  const [genre, setGenre] = useState<GenreKey | null>(null);
  const [now, setNow] = useState<{ today: string; minutes: number } | null>(null);

  // After the first render (which matches the server), apply the link's filters and the real time.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const w = p.get("when") as When | null;
    if (w && WHEN.some((x) => x.key === w)) setWhen(w);
    const a = p.get("area");
    if (a && zones.some((x) => x.key === a)) setArea(a);
    if (p.get("free") === "1") setFree(true);
    const g = p.get("genre");
    if (isGenreKey(g)) setGenre(g);
    setNow(sydneyNow());
    const t = setInterval(() => setNow(sydneyNow()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!now) return;
    const p = new URLSearchParams();
    if (when !== initialWhen) p.set("when", when);
    if (area) p.set("area", area);
    if (free) p.set("free", "1");
    if (genre) p.set("genre", genre);
    const qs = p.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [when, area, free, genre, now, initialWhen]);

  const today = now?.today ?? serverToday;
  // Everything but the genre, so each genre chip can show how many gigs it would leave.
  const unGenred = useMemo(
    () => {
      const zone = zones.find((z) => z.key === area);
      return gigs.filter((g) => (!zone || inZone(g, zone)) && (!free || g.is_free));
    },
    [gigs, area, free, zones],
  );
  const base = useMemo(
    () => (genre ? unGenred.filter((g) => g.genres?.includes(genre)) : unGenred),
    [unGenred, genre],
  );
  const genreCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of unGenred) {
      if (!inWhen(g, when, today) || (now && g.event_date === today && isOver(g, now.minutes))) continue;
      for (const k of g.genres ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [unGenred, when, today, now]);
  // Only genres that have gigs somewhere on the page; zero-count ones stay but go quiet.
  const genreChips = GENRES.filter((x) => gigs.some((g) => g.genres?.includes(x.key)));
  const listed = useMemo(
    () => base.filter((g) => inWhen(g, when, today) && !(now && g.event_date === today && isOver(g, now.minutes))),
    [base, when, today, now],
  );
  const tonight = useMemo(
    () => base.filter((g) => g.event_date === today && !(now && isOver(g, now.minutes))),
    [base, today, now],
  );
  // On the home page the Tonight panel covers today, so the list carries on from tomorrow.
  // Only when the chosen range includes today (Next 7 days, All dates, or a weekend we're already in).
  const rangeIncludesToday = when === "tonight" || when === "week" || when === "all" || (when === "weekend" && weekendRange(today)[0] === today);
  const panelShown = Boolean(showTonight && rangeIncludesToday && tonight.length > 0);
  const shown = panelShown ? listed.filter((g) => g.event_date !== today) : listed;
  const onNow = now ? tonight.filter((g) => isOnNow(g, now.minutes)) : [];
  const later = tonight.filter((g) => !onNow.includes(g));
  const label = WHEN.find((w) => w.key === when)!.label.toLowerCase();
  // On the Tonight view the panel is the whole list, so the count is tonight's gigs, not "0 more".
  const countN = when === "tonight" && panelShown ? tonight.length : shown.length;
  const moreWord = panelShown && when !== "tonight" ? "more " : "";

  return (
    <div className="browser">
      <div className="filters" role="group" aria-label="Filter gigs">
        <div className="chip-row">
          {WHEN.map((w) => (
            <button key={w.key} type="button" className="fchip" aria-pressed={when === w.key} onClick={() => setWhen(w.key)}>
              {w.label}
            </button>
          ))}
        </div>
        <div className="chip-row">
          {zones.map((a) => (
            <button key={a.key} type="button" className="fchip soft" title={a.hint} aria-pressed={area === a.key}
              onClick={() => setArea(area === a.key ? null : a.key)}>
              {a.label}
            </button>
          ))}
          <button type="button" className="fchip soft" aria-pressed={free} onClick={() => setFree(!free)}>Free entry</button>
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

      {panelShown && (
        <section className="tonight" aria-labelledby="tonight-h">
          <h2 id="tonight-h" className="h2">Tonight</h2>
          <div className="tonight-cols">
            {onNow.length > 0 && (
              <div>
                <p className="kicker live">On now</p>
                <ul>{onNow.map((g) => <TonightItem key={g.slug} g={g} />)}</ul>
              </div>
            )}
            {later.length > 0 && (
              <div>
                <p className="kicker">{onNow.length ? "Later tonight" : now ? "Still to come" : "Today"}</p>
                <ul>{later.map((g) => <TonightItem key={g.slug} g={g} />)}</ul>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="count-row">
        <p className="count" aria-live="polite">
          {countN} {moreWord}gig{countN === 1 ? "" : "s"}{" "}
          {when === "all" ? "coming up" : when === "week" ? "in the next 7 days" : label}
          {when === "weekend" || when === "nextweekend"
            ? ` (${rangeLabel(when === "weekend" ? weekendRange(today) : nextWeekendRange(today))})` : ""}
          {genre ? `, ${genreOf(genre)!.label}` : ""}
          {area ? ` in ${zones.find((a) => a.key === area)?.label ?? ""}` : ""}{free ? ", free entry" : ""}
        </p>
        {mapHref && <Link className="map-btn" href={mapHref}>View map</Link>}
      </div>

      {shown.length ? (
        <div className={SPONSOR ? "days-layout with-rail" : "days-layout"}>
          <div className="days">
            {groupByDay(shown).map(([day, list], i, days) => (
              <Fragment key={day}>
                <section className="day">
                  <h3><time dateTime={day}>{longDate(day === "tbc" ? null : day)}</time></h3>
                  <ol>{list.map((g) => <GigRow key={g.slug} g={g} />)}</ol>
                </section>
                {/* On narrower screens the sponsor sits in the list after the second day (or the only one),
                    never above the first gigs; on wide screens it's the banner beside the list instead. */}
                {SPONSOR && i === Math.min(1, days.length - 1) && <SponsorCard s={SPONSOR} />}
              </Fragment>
            ))}
          </div>
          {SPONSOR && <SponsorRail s={SPONSOR} />}
        </div>
      ) : panelShown ? null : (
        <div className="empty">
          <p>
            Nothing{genre ? ` in ${genreOf(genre)!.label.toLowerCase()}` : ""} listed {when === "all" ? "" : label}{area ? " in that area" : ""}{free ? " with free entry" : ""} yet.
            {when === "tomorrow" || when === "tonight" ? " Early in the week is quiet on the beaches; most gigs are Wednesday to Sunday." : ""}
          </p>
          <div className="chip-row">
            {when !== "week" && when !== "all" && <button type="button" className="fchip" onClick={() => setWhen("week")}>Show the next 7 days</button>}
            {area && <button type="button" className="fchip" onClick={() => setArea(null)}>All areas</button>}
            {free && <button type="button" className="fchip" onClick={() => setFree(false)}>Include paid gigs</button>}
            {genre && <button type="button" className="fchip" onClick={() => setGenre(null)}>Any genre</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function TonightItem({ g }: { g: Gig }) {
  const { main } = headline(g);
  const time = timeRange(g.start_time, g.end_time);
  return (
    <li>
      <Link href={`/gigs/${g.slug}`} className="tonight-item">
        <span className="ti-time">{time || "Time not listed"}</span>
        <span className="ti-main">{main}</span>
        <span className="ti-where">{g.venue_name.split(" (")[0]}, {g.suburb}{g.is_free ? " · Free" : ""}</span>
      </Link>
    </li>
  );
}
