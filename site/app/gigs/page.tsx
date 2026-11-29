import type { Metadata } from "next";
import { Crumbs, JsonLd } from "@/components/Chrome";
import { GigsByDay } from "@/components/GigList";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { upcomingGigs } from "@/lib/queries";
import { REGION_NAME } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Upcoming gigs on the ${REGION_NAME}`,
  description: `Every upcoming live music gig on Sydney's ${REGION_NAME}, by date, with times, entry prices and links to the venue's own listing.`,
  alternates: { canonical: "/gigs" },
};

export default async function GigsPage() {
  const gigs = await upcomingGigs({ days: 120 });
  const free = gigs.filter((g) => g.is_free).length;
  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`Upcoming gigs on the ${REGION_NAME}`, gigs),
        breadcrumbLd([{ name: "Gigs", path: "/gigs" }])]} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Gigs" }]} />
      <div className="stack">
        <h1 className="title">Upcoming gigs on the {REGION_NAME}</h1>
        <p className="lede">
          {gigs.length} gigs over the next four months{free ? `, ${free} of them free` : ""}. Times and
          prices are as each venue lists them.
        </p>
      </div>
      <section className="card"><GigsByDay gigs={gigs} /></section>
    </main>
  );
}
