import Link from "@/components/Link";
import VenueMap from "@/components/VenueMap";
import { mapPins } from "@/lib/queries";

type Place = {
  slug: string; name: string; suburb: string;
  address: string | null; postcode: string | null; lat: number | null; lng: number | null;
};

/** Straight-line distance in metres. Good enough for "a few minutes' walk" at suburb scale. */
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function howFar(m: number): string {
  if (m < 1000) {
    const walk = Math.max(1, Math.round((m * 1.3) / 80)); // streets aren't straight lines; ~80 m a minute
    return `${Math.max(50, Math.round(m / 50) * 50)} m · ${walk} min walk`;
  }
  return `${(m / 1000).toFixed(1)} km`;
}

/**
 * "Getting there": the venue on a map with the other venues around it, and the nearest few listed
 * with how far they are and when they next have a gig, so a night out can take in more than one.
 */
export default async function VenueMapCard({ venue }: { venue: Place }) {
  if (venue.lat === null || venue.lng === null) return null;
  const here = { lat: venue.lat, lng: venue.lng };
  let others: (Awaited<ReturnType<typeof mapPins>>[number] & { m: number })[] = [];
  try {
    others = (await mapPins())
      .filter((p) => p.slug !== venue.slug)
      .map((p) => ({ ...p, m: metres(here, p) }))
      .filter((p) => p.m <= 2500)
      .sort((a, b) => a.m - b.m);
  } catch { /* the map still works with just this venue */ }

  const walkable = others.filter((p) => p.m <= 1200);
  const listed = others.filter((p) => p.upcoming > 0).slice(0, 3);
  const pins = [
    { slug: venue.slug, name: venue.name, suburb: venue.suburb, lat: venue.lat, lng: venue.lng },
    ...others.map((p) => ({ slug: p.slug, name: p.name, suburb: p.suburb, lat: p.lat, lng: p.lng,
      upcoming: p.upcoming, note: p.note ? `Next gig ${p.note}` : null })),
  ];

  return (
    <section aria-labelledby="map" className="card stack map-card venue-map-card">
      <div className="stack" style={{ gap: 4 }}>
        <h2 id="map" className="h2">Getting there</h2>
        <p className="src">
          {walkable.length
            ? `${venue.name.split(" (")[0]} and ${walkable.length} other venue${walkable.length === 1 ? "" : "s"} within a short walk. Tap a pin for its next gig.`
            : `${venue.name.split(" (")[0]} on the map. Tap a pin for the venue's next gig.`}
        </p>
      </div>
      <VenueMap height={260} zoom={14} center={[venue.lat, venue.lng]} highlight={venue.slug} cluster={false}
        pins={pins} title={undefined} />
      {listed.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <h3 className="h3">Nearby with gigs coming up</h3>
          <ul className="nearby">
            {listed.map((p) => (
              <li key={p.slug}>
                <Link href={`/venues/${p.slug}`}>{p.name.split(" (")[0]}</Link>
                <span className="src"> · {howFar(p.m)}{p.note ? ` · next gig ${p.note}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
