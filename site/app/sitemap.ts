import { GENRES } from "@/lib/genres";
import type { MetadataRoute } from "next";
import { listAreas, sitemapRows } from "@/lib/queries";
import { SITE_URL } from "@/lib/format";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, areas] = await Promise.all([sitemapRows(), listAreas()]);
  const now = new Date();
  const fixed = ["/", "/gigs", "/venues", "/artists", "/about", "/genres", "/areas/northern-beaches"].map((p) => ({
    url: `${SITE_URL}${p === "/" ? "" : p}`, lastModified: now, changeFrequency: "weekly" as const,
  }));
  return [
    ...fixed,
    ...GENRES.map((g) => ({ url: `${SITE_URL}/genres/${g.slug}`, lastModified: now, changeFrequency: "weekly" as const })),
    ...areas.map((a) => ({ url: `${SITE_URL}/areas/${a.slug}`, lastModified: now, changeFrequency: "weekly" as const })),
    ...rows.map((r) => ({
      url: `${SITE_URL}${r.path}`,
      lastModified: new Date(r.updated_at),
      changeFrequency: "weekly" as const,
    })),
  ];
}
