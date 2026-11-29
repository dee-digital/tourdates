import type { Metadata } from "next";
import Link from "next/link";
import { Crumbs } from "@/components/Chrome";
import { GENRES } from "@/lib/genres";
import { genreCounts } from "@/lib/queries";
import { REGION_NAME } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Gigs by genre on the ${REGION_NAME}`,
  description: `Rock, covers, jazz, acoustic, DJs and more: upcoming gigs on Sydney's ${REGION_NAME} sorted by genre.`,
  alternates: { canonical: "/genres" },
};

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
