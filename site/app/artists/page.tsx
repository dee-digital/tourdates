import type { Metadata } from "next";
import Link from "next/link";
import { Crumbs } from "@/components/Chrome";
import { listArtists } from "@/lib/queries";
import { REGION_NAME, shortDate } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Artists playing the ${REGION_NAME}`,
  description: `Bands, solo acts and DJs with upcoming gigs on Sydney's ${REGION_NAME}, and when they're playing next.`,
  alternates: { canonical: "/artists" },
};

export default async function ArtistsPage() {
  const artists = await listArtists();
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Artists" }]} />
      <div className="stack">
        <h1 className="title">Artists playing the {REGION_NAME}</h1>
        <p className="lede">{artists.length} acts with gigs coming up.</p>
      </div>
      <section className="card">
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {artists.map((a) => (
            <li key={a.slug} className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span className="what"><Link className="t" href={`/artists/${a.slug}`}>{a.name}</Link></span>
              <span className="entry">{a.next_date ? `Next: ${shortDate(a.next_date)}` : ""}{a.upcoming > 1 ? ` · ${a.upcoming} dates` : ""}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
