import { notFound, permanentRedirect } from "next/navigation";
import { listAreas } from "@/lib/queries";
import { allRegions, regionPath, slugify, suburbPath } from "@/lib/regions";

export const dynamic = "force-dynamic";

/** Old addresses (/areas/northern-beaches, /areas/manly) now live under the region: /sydney/northern-beaches/manly. */
export default async function OldAreaPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const regions = await allRegions();
  const region = regions.find((r) => r.slug === slug);
  if (region) permanentRedirect(regionPath(region));
  for (const r of regions) {
    const area = (await listAreas(r.slug)).find((a) => slugify(a.name) === slug);
    if (area) permanentRedirect(suburbPath(r, area.name));
  }
  notFound();
}
