import type { Metadata } from "next";
import Link from "@/components/Link";
import { search } from "@/lib/queries";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const results = q.length >= 2 ? await search(q) : { artists: [], venues: [] };
  return (
    <main className="wrap">
      <h1 className="title">{q ? `Results for “${q}”` : "Search"}</h1>
      <div className="grid-2">
        <section className="card stack">
          <h2 className="h2">Artists</h2>
          {results.artists.length ? (
            <div className="chips">{results.artists.map((a) => <Link key={a.slug} className="chip" href={`/artists/${a.slug}`}>{a.name}</Link>)}</div>
          ) : <p className="src">No artists found.</p>}
        </section>
        <section className="card stack">
          <h2 className="h2">Venues</h2>
          {results.venues.length ? (
            <div className="chips">{results.venues.map((v) => <Link key={v.slug} className="chip" href={`/venues/${v.slug}`}>{v.name}<small>{v.suburb}</small></Link>)}</div>
          ) : <p className="src">No venues found.</p>}
        </section>
      </div>
    </main>
  );
}
