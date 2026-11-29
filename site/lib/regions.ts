/** Regions: each launchable area (Northern Beaches today) and its settings, from the regions table. */
import { cache } from "react";
import { query } from "./db";

export type Zone = {
  key: string;
  label: string;
  hint?: string;
  /** Suburbs in this part of the region. */
  suburbs?: string[];
  /** Or a whole region, when the filter is choosing between regions. */
  region?: string;
};

export type Region = {
  id: number;
  slug: string;
  name: string;
  /** "on the Northern Beaches", "in Wollongong" */
  phrase: string;
  /** "the beaches": used in the home headline */
  nickname: string | null;
  city: string;
  city_slug: string;
  state: string;
  status: "live" | "building" | "hidden";
  tagline: string | null;
  intro: string | null;
  /** "the Northern Beaches": for the acknowledgement of country */
  place: string | null;
  zones: Zone[];
};

/** Every region, live first. Building regions are reachable by URL (noindexed) but kept off lists. */
export const allRegions = cache(async (): Promise<Region[]> =>
  query<Region>(`SELECT id, slug, name, COALESCE(phrase, 'in ' || name) AS phrase, nickname, city, city_slug, state,
                        status, tagline, intro, place, zones
                 FROM regions WHERE status <> 'hidden' ORDER BY (status = 'live') DESC, sort, name`));

export const liveRegions = cache(async (): Promise<Region[]> =>
  (await allRegions()).filter((r) => r.status === "live"));

/** The region the home page shows: the first live one. */
export const defaultRegion = cache(async (): Promise<Region | null> => (await liveRegions())[0] ?? null);

export async function getRegion(city: string, slug: string): Promise<Region | null> {
  return (await allRegions()).find((r) => r.city_slug === city && r.slug === slug) ?? null;
}

export function regionPath(r: Pick<Region, "city_slug" | "slug">): string {
  return `/${r.city_slug}/${r.slug}`;
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’.]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function suburbPath(r: Pick<Region, "city_slug" | "slug">, suburb: string): string {
  return `${regionPath(r)}/${slugify(suburb)}`;
}

/**
 * Where the site covers, for copy that isn't about one region:
 * one region -> "on Sydney's Northern Beaches"; several -> "across the Northern Beaches, Central Coast and …".
 */
export function coverage(regions: Region[], withCity = true): string {
  if (regions.length === 1) {
    const r = regions[0];
    // "on the Northern Beaches" -> "on Sydney's Northern Beaches"; "in Wollongong" stays as it is.
    const m = r.phrase.match(/^(on|in) the (.+)$/);
    return withCity && m && r.city !== r.name ? `${m[1]} ${r.city}'s ${m[2]}` : r.phrase;
  }
  if (!regions.length) return "near you";
  const names = regions.map((r) => r.name);
  return `across ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Filter chips for a page that lists several regions: one chip per region. */
export function regionZones(regions: Region[]): Zone[] {
  return regions.map((r) => ({ key: r.slug, label: r.name, hint: r.tagline ?? undefined, region: r.slug }));
}
