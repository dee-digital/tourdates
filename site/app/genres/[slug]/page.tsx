import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigsByDay } from "@/components/GigList";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { GENRES, genreBySlug } from "@/lib/genres";
import { genreArtists, genreCounts, upcomingGigs } from "@/lib/queries";
import { coverage, liveRegions } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = false;

export function generateStaticParams() {
  return GENRES.map((g) => ({ slug: g.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = genreBySlug((await params).slug);
  if (!g) return {};
  const regions = await liveRegions();
  const tag = regions.length === 1 && regions[0].tagline ? `, ${regions[0].tagline}` : "";
  return {
    title: `${g.label} gigs ${coverage(regions, false)}`,
    description: `Upcoming ${g.label.toLowerCase()} gigs ${coverage(regions)}${tag}: who's playing, where, times and entry. ${g.about}`,
    alternates: { canonical: `/genres/${g.slug}` },
  };
}

export default async function GenrePage({ params }: Props) {
  const g = genreBySlug((await params).slug);
  if (!g) notFound();
  const [gigs, artists, counts, regions] = await Promise.all([
    upcomingGigs({ genre: g.key, days: 120 }),
    genreArtists(g.key),
    genreCounts(),
    liveRegions(),
  ]);
  const others = GENRES.filter((x) => x.key !== g.key && (counts[x.key] ?? 0) > 0);
  const free = gigs.filter((x) => x.is_free).length;

  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`${g.label} gigs ${coverage(regions, false)}`, gigs),
        breadcrumbLd([{ name: "Genres", path: "/genres" }, { name: g.label, path: `/genres/${g.slug}` }])]} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Genres", path: "/genres" }, { name: g.label }]} />
      <div className="stack">
        <p className="kicker accent">{regions.map((r) => r.name).join(" · ")}</p>
        <h1 className="title">{g.label} gigs</h1>
        <p className="lede">
          {g.about}{" "}
          {gigs.length
            ? `${gigs.length} coming up${free ? `, ${free} of them free` : ""}.`
            : "Nothing listed right now; we check the venues every week."}
        </p>
        <p><Link className="more" href={`/?genre=${g.key}`}>See this week&apos;s {g.label} gigs on the home page</Link></p>
      </div>
      <div className="grid-2">
        <section className="card"><GigsByDay gigs={gigs} empty={`No ${g.label.toLowerCase()} gigs listed yet.`} /></section>
        <div className="stack" style={{ gap: 24 }}>
          {artists.length > 0 && (
            <section aria-labelledby="a" className="card stack">
              <h2 id="a" className="h2">Who&apos;s playing</h2>
              <div className="chips">
                {artists.map((a) => <Link key={a.slug} className="chip" href={`/artists/${a.slug}`}>{a.name}<small>{a.upcoming}</small></Link>)}
              </div>
            </section>
          )}
          <section aria-labelledby="o" className="card stack">
            <h2 id="o" className="h2">Other genres</h2>
            <div className="chips">
              {others.map((x) => <Link key={x.key} className="chip" href={`/genres/${x.slug}`}>{x.label}<small>{counts[x.key]}</small></Link>)}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
