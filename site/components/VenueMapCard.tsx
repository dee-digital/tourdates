import VenueMap from "@/components/VenueMap";
import { mapsUrl } from "@/lib/gigview";

type Place = {
  slug: string; name: string; suburb: string;
  address: string | null; postcode: string | null; lat: number | null; lng: number | null;
};

/** The venue on a map in its own card, with the address and a Directions link underneath. */
export default function VenueMapCard({ venue }: { venue: Place }) {
  if (venue.lat === null || venue.lng === null) return null;
  const address = [venue.address, venue.suburb, `NSW ${venue.postcode ?? ""}`.trim()].filter(Boolean).join(", ");
  return (
    <section className="card map-card venue-map-card" aria-label={`Map of ${venue.name}`}>
      <VenueMap height={260} zoom={16}
        pins={[{ slug: venue.slug, name: venue.name, suburb: venue.suburb, lat: venue.lat, lng: venue.lng }]} />
      <p className="src">
        {address} · <a href={mapsUrl(venue.name, venue.suburb)} target="_blank" rel="noopener">Directions</a>
      </p>
    </section>
  );
}
