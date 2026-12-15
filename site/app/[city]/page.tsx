import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs } from "@/components/Chrome";
import { allRegions, regionPath } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return [...new Set((await allRegions()).map((r) => r.city_slug))].map((city) => ({ city }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ city: string }> };

async function cityRegions(city: string) {
  return (await allRegions()).filter((r) => r.city_slug === city && r.status === "live");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const regions = await cityRegions((await params).city);
  if (!regions.length) return {};
  return {
    title: `Live music and gigs in ${regions[0].city}, by area`,
    description: `Gig guides for ${regions.map((r) => r.name).join(", ")}: every venue's lineup, checked weekly.`,
    alternates: { canonical: `/${regions[0].city_slug}` },
  };
}

export default async function CityPage({ params }: Props) {
  const regions = await cityRegions((await params).city);
  if (!regions.length) notFound();
  const city = regions[0].city;
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: city }]} />
      <div className="stack">
        <h1 className="title">Live music in {city}</h1>
        <p className="lede">Pick an area. We&apos;re adding more of {city} as each one fills up.</p>
      </div>
      <ul className="genre-list">
        {regions.map((r) => (
          <li key={r.slug}>
            <Link href={regionPath(r)}>
              <b>{r.name}</b>
              {r.tagline && <span>{r.tagline}</span>}
              <small>See what&apos;s on</small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
