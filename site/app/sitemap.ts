import { GENRES } from "@/lib/genres";
import type { MetadataRoute } from "next";
import { listAreas, sitemapRows } from "@/lib/queries";
import { liveRegions, regionPath, suburbPath } from "@/lib/regions";
import { SITE_URL } from "@/lib/format";
import { REHEARSAL_REGIONS } from "@/lib/rehearsal";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, areas, regions] = await Promise.all([sitemapRows(), listAreas(), liveRegions()]);
  const now = new Date();
  const fixed = ["/", "/gigs", "/venues", "/artists", "/about", "/genres", ...new Set(regions.map((r) => `/${r.city_slug}`)), ...regions.map(regionPath), ...regions.filter((r) => REHEARSAL_REGIONS.includes(r.slug)).map((r) => `${regionPath(r)}/rehearsal-studios`)].map((p) => ({
    url: `${SITE_URL}${p === "/" ? "" : p}`, lastModified: now, changeFrequency: "weekly" as const,
  }));
  return [
    ...fixed,
    ...GENRES.map((g) => ({ url: `${SITE_URL}/genres/${g.slug}`, lastModified: now, changeFrequency: "weekly" as const })),
    ...areas.map((a) => ({ url: `${SITE_URL}${suburbPath({ city_slug: a.city_slug, slug: a.region_slug }, a.name)}`, lastModified: now, changeFrequency: "weekly" as const })),
    ...rows.map((r) => ({
      url: `${SITE_URL}${r.path}`,
      lastModified: new Date(r.updated_at),
      changeFrequency: "weekly" as const,
    })),
  ];
}
