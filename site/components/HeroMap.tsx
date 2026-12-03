import VenueMap from "@/components/VenueMap";
import { mapsUrl } from "@/lib/gigview";

type Place = {
  slug: string; name: string; suburb: string;
  address: string | null; postcode: string | null; lat: number | null; lng: number | null;
};

/** The venue on a small map, tucked under the hero card so "where is it?" is answered above the fold. */
export default function HeroMap({ venue }: { venue: Place }) {
  if (venue.lat === null || venue.lng === null) return null;
  const address = [venue.address, venue.suburb, `NSW ${venue.postcode ?? ""}`.trim()].filter(Boolean).join(", ");
  return (
    <div className="hero-map">
      <VenueMap height={200} zoom={16} title={undefined}
        pins={[{ slug: venue.slug, name: venue.name, suburb: venue.suburb, lat: venue.lat, lng: venue.lng }]} />
      <p className="src">
        {address} · <a href={mapsUrl(venue.name, venue.suburb)} target="_blank" rel="noopener">Directions</a>
      </p>
    </div>
  );
}
