import type { MetadataRoute } from "next";
import { listAreas, sitemapRows } from "@/lib/queries";
import { SITE_URL } from "@/lib/format";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, areas] = await Promise.all([sitemapRows(), listAreas()]);
  const now = new Date();
  const fixed = ["/", "/gigs", "/venues", "/artists", "/about", "/areas/northern-beaches"].map((p) => ({
    url: `${SITE_URL}${p === "/" ? "" : p}`, lastModified: now, changeFrequency: "daily" as const,
  }));
  return [
    ...fixed,
    ...areas.map((a) => ({ url: `${SITE_URL}/areas/${a.slug}`, lastModified: now, changeFrequency: "daily" as const })),
    ...rows.map((r) => ({
      url: `${SITE_URL}${r.path}`,
      lastModified: new Date(r.updated_at),
      changeFrequency: (r.path.startsWith("/gigs/") ? "daily" : "weekly") as "daily" | "weekly",
    })),
  ];
}
