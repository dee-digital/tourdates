import type { Metadata } from "next";
import Link from "next/link";
import { Crumbs } from "@/components/Chrome";
import { listVenues } from "@/lib/queries";
import { REGION_NAME, shortDate } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Live music venues on the ${REGION_NAME}`,
  description: `Pubs, breweries, RSLs and clubs with live music on Sydney's ${REGION_NAME}, and what's on at each.`,
  alternates: { canonical: "/venues" },
};

export default async function VenuesPage() {
  const venues = await listVenues();
  return (
    <main className="wrap">
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Venues" }]} />
      <div className="stack">
        <h1 className="title">Live music venues on the {REGION_NAME}</h1>
        <p className="lede">{venues.length} venues, from Manly to Avalon.</p>
      </div>
      <section className="card">
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {venues.map((v) => (
            <li key={v.slug} className="gig-row" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span className="what">
                <Link className="t" href={`/venues/${v.slug}`}>{v.name}</Link>
                <span className="where">{v.suburb}</span>
              </span>
              <span className="entry">
                {v.upcoming ? `${v.upcoming} upcoming · next ${shortDate(v.next_date)}` : "No lineups online"}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
