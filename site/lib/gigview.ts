/** Pure helpers shared by server and client components for showing gigs. */
import type { Gig } from "./queries";

export type AreaKey = "manly" | "middle" | "pittwater";

export const AREAS: { key: AreaKey; label: string; hint: string }[] = [
  { key: "manly", label: "Manly & Freshwater", hint: "Manly, Freshwater, Balgowlah" },
  { key: "middle", label: "Brookvale to Narrabeen", hint: "Brookvale, Dee Why, Collaroy, Narrabeen" },
  { key: "pittwater", label: "Pittwater", hint: "Mona Vale to Palm Beach" },
];

const AREA_OF: Record<string, AreaKey> = {
  manly: "manly", freshwater: "manly", balgowlah: "manly", fairlight: "manly", queenscliff: "manly",
  "curl curl": "manly", "north curl curl": "manly",
  brookvale: "middle", "dee why": "middle", "manly vale": "middle", collaroy: "middle", narrabeen: "middle",
  "north narrabeen": "middle", belrose: "middle", "frenchs forest": "middle", forestville: "middle", cromer: "middle",
  "mona vale": "pittwater", warriewood: "pittwater", "elanora heights": "pittwater", newport: "pittwater",
  "avalon beach": "pittwater", avalon: "pittwater", "church point": "pittwater", bayview: "pittwater",
  "palm beach": "pittwater", "whale beach": "pittwater", bilgola: "pittwater",
};

export function areaOf(suburb: string): AreaKey | null {
  return AREA_OF[suburb.trim().toLowerCase()] ?? null;
}

const GENERIC_TITLE = [
  /^(mon|tues|wednes|thurs|fri|satur|sun)day\b.*\bbill$/i,
  /\bsession,?\s+\d{1,2}\s+[a-z]{3}/i,
  /^december gigs$/i,
];

function joinNames(names: string[], max = 3): string {
  if (names.length <= max) {
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}` : names[0] ?? "";
  }
  return `${names.slice(0, max).join(", ")} + ${names.length - max} more`;
}

/** Lead with who's playing; the event name becomes the second line when it adds something. */
export function headline(g: Pick<Gig, "title" | "artists">): { main: string; sub: string | null } {
  const names = g.artists.map((a) => a.name);
  if (!names.length) return { main: g.title, sub: null };
  const main = joinNames(names);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const titleAddsNothing =
    GENERIC_TITLE.some((re) => re.test(g.title)) ||
    norm(g.title) === norm(main) ||
    names.some((n) => norm(n) === norm(g.title));
  return { main, sub: titleAddsNothing ? null : g.title };
}

export function shortBlurb(text: string | null, max = 70): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (/^(headliner|original set|dj|singer)$/i.test(t)) return null;
  return t.length > max ? `${t.slice(0, max - 1).replace(/[ ,;:.]+$/, "")}…` : t;
}

/** "$25 members, $35 guests" -> "From $25" in lists; full text stays on the gig page. */
export function shortEntry(g: Pick<Gig, "is_free" | "entry_text" | "price_min">): string {
  if (g.is_free) return "Free";
  if (!g.entry_text) return "";
  const amounts = g.entry_text.match(/\$\s?\d/g) ?? [];
  if (amounts.length > 1 && g.price_min !== null) return `From $${Number(g.price_min).toFixed(0)}`;
  return g.entry_text.length > 18 && g.price_min !== null ? `$${Number(g.price_min).toFixed(0)}` : g.entry_text;
}

export function mapsUrl(venue: string, suburb: string): string {
  const q = `${venue.split("(")[0].trim()}, ${suburb} NSW`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** Minutes since midnight; times after midnight but before 6am belong to the night before. */
export function minutes(t: string | null): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** Has this gig finished, given the current Sydney time in minutes? Unknown times never count as over. */
export function isOver(g: Pick<Gig, "start_time" | "end_time">, nowMin: number): boolean {
  const start = minutes(g.start_time);
  if (start === null) return false;
  let end = minutes(g.end_time);
  if (end === null) end = start + 180;
  if (end < start) end += 24 * 60;
  return nowMin > end;
}

export function isOnNow(g: Pick<Gig, "start_time" | "end_time">, nowMin: number): boolean {
  const start = minutes(g.start_time);
  if (start === null) return false;
  return nowMin >= start && !isOver(g, nowMin);
}
