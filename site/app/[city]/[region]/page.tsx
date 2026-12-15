import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import RegionGuide from "@/components/RegionGuide";
import { breadcrumbLd } from "@/lib/jsonld";
import { allRegions, getRegion, regionPath } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await allRegions()).map((r) => ({ city: r.city_slug, region: r.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ city: string; region: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, region: slug } = await params;
  const r = await getRegion(city, slug);
  if (!r) return {};
  return {
    title: `Live music and gigs ${r.phrase}${r.city !== r.name ? `, ${r.city}` : ""}`,
    description: `Every upcoming gig ${r.phrase}${r.tagline ? ` (${r.tagline})` : ""}: pubs, breweries, RSLs and clubs, with times, entry and links to the venues' own listings, checked weekly.`,
    alternates: { canonical: regionPath(r) },
    // Regions still being built are crawled but kept out of search until they look alive.
    robots: r.status === "live" ? undefined : { index: false, follow: true },
  };
}

export default async function RegionPage({ params }: Props) {
  const { city, region: slug } = await params;
  const r = await getRegion(city, slug);
  if (!r) notFound();
  return (
    <main className="wrap home">
      <JsonLd data={breadcrumbLd([{ name: r.city, path: `/${r.city_slug}` }, { name: r.name, path: regionPath(r) }])} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: r.city, path: `/${r.city_slug}` }, { name: r.name }]} />
      <RegionGuide
        region={r}
        heading={
          <header className="stack">
            <p className="kicker accent">{r.city !== r.name ? `${r.city}, ${r.state}` : r.state}{r.tagline ? ` · ${r.tagline}` : ""}</p>
            <h1 className="title">Live music {r.phrase}</h1>
            {r.intro && <p className="lede">{r.intro}</p>}
            {r.status !== "live" && <p className="notice">We&apos;re still filling in this area. It&apos;ll go public once there are enough gigs.</p>}
          </header>
        }
      />
    </main>
  );
}
