import Link from "@/components/Link";

export default function NotFound() {
  return (
    <main className="wrap">
      <h1 className="title">Page not found</h1>
      <p className="lede">That gig, artist or venue isn&apos;t listed. <Link href="/gigs">See all upcoming gigs</Link>.</p>
    </main>
  );
}
