import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigsByDay } from "@/components/GigList";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { listAreas, listVenues, upcomingGigs } from "@/lib/queries";
import { allRegions, getRegion, regionPath, slugify, suburbPath } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const out: { city: string; region: string; suburb: string }[] = [];
    for (const r of await allRegions()) {
      for (const a of await listAreas(r.slug)) out.push({ city: r.city_slug, region: r.slug, suburb: slugify(a.name) });
    }
    return out;
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ city: string; region: string; suburb: string }> };

async function resolve(p: Props["params"]) {
  const { city, region, suburb } = await p;
  const r = await getRegion(city, region);
  if (!r) return null;
  const areas = await listAreas(r.slug);
  const area = areas.find((a) => slugify(a.name) === suburb);
  return area ? { r, area, areas } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve(params);
  if (!found) return {};
  const { r, area } = found;
  return {
    title: `Live music and gigs in ${area.name}`,
    description: `Upcoming gigs in ${area.name}, ${r.phrase.replace(/^(on|in) /, "")}: every venue, every lineup, with times and entry.`,
    alternates: { canonical: suburbPath(r, area.name) },
    robots: r.status === "live" ? undefined : { index: false, follow: true },
  };
}

export default async function SuburbPage({ params }: Props) {
  const found = await resolve(params);
  if (!found) notFound();
  const { r, area, areas } = found;
  const [gigs, venues] = await Promise.all([
    upcomingGigs({ region: r.slug, suburb: area.name, days: 60 }),
    listVenues({ region: r.slug, suburb: area.name }),
  ]);
  const nearby = areas.filter((a) => a.name !== area.name && a.upcoming > 0);

  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`Gigs in ${area.name}`, gigs),
        breadcrumbLd([{ name: r.city, path: `/${r.city_slug}` }, { name: r.name, path: regionPath(r) },
          { name: area.name, path: suburbPath(r, area.name) }])]} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: r.name, path: regionPath(r) }, { name: area.name }]} />
      <div className="stack">
        <p className="kicker accent">{r.name}, {r.city}</p>
        <h1 className="title">Gigs in {area.name}</h1>
        <p className="lede">{gigs.length} gigs in the next 60 days across {venues.filter((v) => v.upcoming).length} venues.</p>
      </div>
      <div className="grid-2">
        <section className="card"><GigsByDay gigs={gigs} empty={`No gigs listed in ${area.name} yet.`} /></section>
        <div className="stack" style={{ gap: 24 }}>
          <section aria-labelledby="v" className="card stack">
            <h2 id="v" className="h2">Venues</h2>
            <div className="chips">
              {venues.map((v) => <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name}<small>{v.upcoming}</small></Link>)}
            </div>
          </section>
          {nearby.length > 0 && (
            <section aria-labelledby="s" className="card stack">
              <h2 id="s" className="h2">Elsewhere {r.phrase}</h2>
              <div className="chips">
                {nearby.map((a) => <Link key={a.name} className="chip" href={suburbPath(r, a.name)}>{a.name}<small>{a.upcoming}</small></Link>)}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
