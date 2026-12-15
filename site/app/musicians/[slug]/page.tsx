import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigListFlat } from "@/components/GigList";
import { breadcrumbLd, musicianLd } from "@/lib/jsonld";
import { getMusician, listMusicians, upcomingGigs } from "@/lib/queries";
import { hostOf, shortDate } from "@/lib/format";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await listMusicians()).map((m) => ({ slug: m.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ slug: string }> };

function and(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await getMusician((await params).slug);
  if (!data) return {};
  const { musician: m, bands } = data;
  const next = (await upcomingGigs({ musician: m.slug, limit: 1 }))[0];
  return {
    title: `${m.name}: bands and upcoming gigs`,
    description: `${m.name} plays in ${and(bands.map((b) => b.name))}.` +
      (next ? ` Next gig ${shortDate(next.event_date)} at ${next.venue_name}, ${next.suburb}.` : ""),
    alternates: { canonical: `/musicians/${m.slug}` },
    // A page for someone in one band says little the band's page doesn't, so it stays out of search.
    robots: { index: bands.length >= 2 || !!m.own, follow: true },
  };
}

export default async function MusicianPage({ params }: Props) {
  const data = await getMusician((await params).slug);
  if (!data || !data.bands.length) notFound();
  const { musician: m, bands } = data;
  const upcoming = await upcomingGigs({ musician: m.slug });
  const sources = [...new Set(bands.map((b) => b.source).filter((x): x is string => !!x))];

  return (
    <main className="wrap">
      <JsonLd data={[musicianLd(m, bands),
        breadcrumbLd([{ name: "Artists", path: "/artists" }, { name: m.name, path: `/musicians/${m.slug}` }])]} />
      <Crumbs items={[{ name: "Artists", path: "/artists" }, { name: m.name }]} />

      <section className="hero">
        <div className="copy">
          <p className="kicker accent">Musician</p>
          <h1 className="display">{m.name}</h1>
          <p className="lede">
            Plays in {bands.map((b, i) => (
              <span key={b.slug}>{i > 0 && (i === bands.length - 1 ? " and " : ", ")}
                <Link href={`/artists/${b.slug}`}>{b.name}</Link>{b.role ? ` (${b.role})` : ""}</span>
            ))}
            {m.own && <>, and gigs under their own name as <Link href={`/artists/${m.own.slug}`}>{m.own.name}</Link></>}.
          </p>
        </div>
      </section>

      <div className="grid-2">
        <section aria-labelledby="dates" className="card stack">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="dates" className="h2">Upcoming gigs</h2>
            <p className="src">Every band {m.name} plays in, in one list</p>
          </div>
          {upcoming.length ? <GigListFlat gigs={upcoming} /> : <p className="src">No upcoming gigs listed.</p>}
        </section>
        <section aria-labelledby="bands" className="card stack">
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="bands" className="h2">Bands</h2>
            {sources.length > 0 && (
              <p className="src">Line-ups as published on {sources.map((u, i) => (
                <span key={u}>{i > 0 && ", "}<a href={u} target="_blank" rel="noopener nofollow">{hostOf(u)}</a></span>
              ))}</p>
            )}
          </div>
          <ul className="members">
            {bands.map((b) => (
              <li key={b.slug}>
                <Link href={`/artists/${b.slug}`}>{b.name}</Link>
                {b.role && <span className="role">{b.role}</span>}
                <span className="also">{b.upcoming ? `${b.upcoming} upcoming gig${b.upcoming === 1 ? "" : "s"}` : "No gigs listed right now"}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
