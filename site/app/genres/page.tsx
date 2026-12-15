import type { Metadata } from "next";
import Link from "@/components/Link";
import { Crumbs } from "@/components/Chrome";
import { GENRES } from "@/lib/genres";
import { genreCounts } from "@/lib/queries";
import { coverage, liveRegions } from "@/lib/regions";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

export async function generateMetadata(): Promise<Metadata> {
  const regions = await liveRegions();
  return {
    title: `Gigs by genre ${coverage(regions, false)}`,
    description: `Rock, covers, jazz, acoustic, DJs and more: upcoming gigs ${coverage(regions)} sorted by genre.`,
    alternates: { canonical: "/genres" },
  };
}

export default async function GenresPage() {
  const counts = await genreCounts();
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Genres" }]} />
      <div className="stack">
        <h1 className="title">Gigs by genre</h1>
        <p className="lede">Every act gets a genre, so you can skip straight to what you&apos;re in the mood for.</p>
      </div>
      <ul className="genre-list">
        {GENRES.map((g) => (
          <li key={g.key}>
            <Link href={`/genres/${g.slug}`}>
              <b>{g.label}</b>
              <span>{g.about}</span>
              <small>{counts[g.key] ? `${counts[g.key]} coming up` : "Nothing listed right now"}</small>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
