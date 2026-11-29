import type { Metadata } from "next";
import { Crumbs, JsonLd } from "@/components/Chrome";
import GigBrowser from "@/components/GigBrowser";
import { breadcrumbLd, itemListLd } from "@/lib/jsonld";
import { upcomingGigs } from "@/lib/queries";
import { REGION_NAME, todaySydney } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Upcoming gigs on the ${REGION_NAME}`,
  description: `Every upcoming live music gig on Sydney's ${REGION_NAME}, by date, with times, entry prices and links to the venue's own listing.`,
  alternates: { canonical: "/gigs" },
};

export default async function GigsPage() {
  const gigs = await upcomingGigs({ days: 120 });
  return (
    <main className="wrap">
      <JsonLd data={[itemListLd(`Upcoming gigs on the ${REGION_NAME}`, gigs),
        breadcrumbLd([{ name: "Gigs", path: "/gigs" }])]} />
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "Gigs" }]} />
      <header className="intro">
        <h1 className="title">Upcoming gigs on the {REGION_NAME}</h1>
        <p className="lede">Times and prices as each venue lists them. Pick a night or an area to narrow it down.</p>
      </header>
      <GigBrowser gigs={gigs} today={todaySydney()} initialWhen="all" />
    </main>
  );
}
