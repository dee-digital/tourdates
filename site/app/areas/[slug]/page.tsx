import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigsByDay } from "@/components/GigList";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { listAreas, listVenues, upcomingGigs } from "@/lib/queries";
import { REGION_NAME } from "@/lib/format";

export const revalidate = 3600;
export const dynamicParams = true;

const REGION_SLUG = "northern-beaches";

export async function generateStaticParams() {
  try {
    return [{ slug: REGION_SLUG }, ...(await listAreas()).map((a) => ({ slug: a.slug }))];
  } catch {
    return [{ slug: REGION_SLUG }];
  }
}

type Props = { params: Promise<{ slug: string }> };

async function resolve(slug: string) {
  if (slug === REGION_SLUG) return { name: REGION_NAME, suburb: undefined as string | undefined };
  const area = (await listAreas()).find((a) => a.slug === slug);
  return area ? { name: area.name, suburb: area.name } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const area = await resolve(slug);
  if (!area) return {};
  return {
    title: `Live music and gigs in ${area.name}`,
    description: `Upcoming gigs in ${area.name}${area.suburb ? `, on Sydney's ${REGION_NAME}` : ", Sydney"}: every venue, every lineup, with times and entry.`,
    alternates: { canonical: `/areas/${slug}` },
  };
}

export default async function AreaPage({ params }: Props) {
  const slug = (await params).slug;
  const area = await resolve(slug);
  if (!area) notFound();
  const [gigs, venues, areas] = await Promise.all([
    upcomingGigs({ suburb: area.suburb, days: 60 }),
    listVenues(area.suburb),
    area.suburb ? Promise.resolve([]) : listAreas(),
  ]);

  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`Gigs in ${area.name}`, gigs),
        breadcrumbLd([{ name: REGION_NAME, path: `/areas/${REGION_SLUG}` }, ...(area.suburb ? [{ name: area.name, path: `/areas/${slug}` }] : [])])]} />
      <Crumbs items={[{ name: "Home", path: "/" },
        ...(area.suburb ? [{ name: REGION_NAME, path: `/areas/${REGION_SLUG}` }] : []), { name: area.name }]} />
      <div className="stack">
        <p className="kicker accent">{area.suburb ? `${REGION_NAME}, Sydney` : "Sydney"}</p>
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
          {areas.length > 0 && (
            <section aria-labelledby="s" className="card stack">
              <h2 id="s" className="h2">Suburbs</h2>
              <div className="chips">
                {areas.map((a) => <Link key={a.slug} className="chip" href={`/areas/${a.slug}`}>{a.name}<small>{a.upcoming}</small></Link>)}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
