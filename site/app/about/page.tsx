import type { Metadata } from "next";
import { Crumbs, Stat } from "@/components/Chrome";
import { totals } from "@/lib/queries";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate

export const metadata: Metadata = {
  title: "How the listings work",
  description: "How tourdates.info finds, checks and updates every gig listing, automatically, every week.",
  alternates: { canonical: "/about" },
};

export default async function About() {
  const t = await totals();
  return (
    <main className="wrap" style={{ maxWidth: 820 }}>
      <Crumbs items={[{ name: "Home", path: "/" }, { name: "How the listings work" }]} />
      <h1 className="title">How the listings work</h1>
      {t && (
        <div className="stats">
          <Stat value={t.gigs} label="Upcoming gigs listed" accent />
          <Stat value={t.venues} label="Venues with gigs coming up" />
          <Stat value={t.acts} label="Acts playing" />
          <Stat value={t.sources} label="Sources checked weekly" />
        </div>
      )}
      <section className="card stack" style={{ fontSize: 17, lineHeight: 1.6 }}>
        <p style={{ margin: 0 }}>
          Every week we read each venue&apos;s own gig page, the ticketing pages it uses and its official Instagram
          account. We record the date, time, lineup and entry price exactly as the venue lists them, and link back
          to where we found each gig.
        </p>
        <p style={{ margin: 0 }}>
          A gig is shown straight away when its source is the venue itself and a second automatic check agrees with
          it, or when two sources agree. When we&apos;ve only seen it in one place, it&apos;s marked
          &ldquo;details to be confirmed&rdquo;. Listings that don&apos;t add up, such as a date whose weekday
          doesn&apos;t match, aren&apos;t shown until the venue fixes them.
        </p>
        <p style={{ margin: 0 }}>
          When a gig disappears from the venue&apos;s listings two weeks running, we mark it as taken down. We never
          copy photos or videos: band videos, music and posts are shown with YouTube&apos;s, Spotify&apos;s and
          Instagram&apos;s official embeds from the artists&apos; own accounts.
        </p>
        <p style={{ margin: 0 }}>
          Venue or band and something&apos;s wrong? Use &ldquo;Something wrong with this listing?&rdquo; on the
          gig&apos;s page, and we&apos;ll recheck your listing at the next weekly check.
        </p>
      </section>
    </main>
  );
}
