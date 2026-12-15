import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Crumbs, JsonLd } from "@/components/Chrome";
import VenueMap, { type MapPin } from "@/components/VenueMap";
import { breadcrumbLd } from "@/lib/jsonld";
import { allRegions, getRegion, regionPath } from "@/lib/regions";
import { KIND_LABEL, REHEARSAL_CHECKED, REHEARSAL_REGIONS, rehearsalStudios, type Studio, type StudioKind } from "@/lib/rehearsal";

export const revalidate = 86400; // daily; the crawl refreshes changed pages straight away via /api/revalidate
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    return (await allRegions())
      .filter((r) => REHEARSAL_REGIONS.includes(r.slug))
      .map((r) => ({ city: r.city_slug, region: r.slug }));
  } catch {
    return [];
  }
}

type Props = { params: Promise<{ city: string; region: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, region: slug } = await params;
  const r = await getRegion(city, slug);
  if (!r || rehearsalStudios(r.slug).length === 0) return {};
  return {
    title: `Rehearsal studios and band rooms ${r.phrase}`,
    description: `Where bands and musicians can rehearse ${r.phrase}: rehearsal studios, recording studios and council halls, with prices, gear, hours and how to book.`,
    alternates: { canonical: `${regionPath(r)}/rehearsal-studios` },
    robots: r.status === "live" ? undefined : { index: false, follow: true },
  };
}

const ORDER: StudioKind[] = ["rehearsal", "recording", "council"];

export default async function RehearsalPage({ params }: Props) {
  const { city, region: slug } = await params;
  const r = await getRegion(city, slug);
  const studios = r ? rehearsalStudios(r.slug) : [];
  if (!r || studios.length === 0) notFound();

  const path = `${regionPath(r)}/rehearsal-studios`;
  const pins: MapPin[] = studios.map((s) => ({
    slug: s.slug, name: s.name, suburb: s.suburb, lat: s.lat, lng: s.lng, href: `#${s.slug}`,
    note: s.prices[0] ?? "Prices on request",
  }));

  return (
    <main className="wrap stack" style={{ gap: 28 }}>
      <JsonLd data={[
        breadcrumbLd([{ name: r.name, path: regionPath(r) }, { name: "Rehearsal studios", path }]),
        {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: `Rehearsal studios ${r.phrase}`,
          itemListElement: studios.map((s, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "LocalBusiness",
              name: s.name,
              address: s.address,
              geo: { "@type": "GeoCoordinates", latitude: s.lat, longitude: s.lng },
              ...(s.prices[0] ? { priceRange: s.prices[0] } : {}),
            },
          })),
        },
      ]} />
      <Crumbs items={[{ name: r.name, path: regionPath(r) }, { name: "Rehearsal studios" }]} />
      <header className="stack">
        <p className="kicker accent">For bands and musicians</p>
        <h1 className="title">Where to rehearse {r.phrase}</h1>
        <p className="lede">
          Every rehearsal room we could find {r.phrase}, with what each one costs, what gear comes with the room and
          how to book. Most of the dedicated studios are in Brookvale&apos;s industrial streets.
        </p>
        <p className="src">
          Prices as published by each studio, checked {REHEARSAL_CHECKED}. Always confirm when you book. Run a studio
          we&apos;ve missed, or something&apos;s out of date? Let us know through the report link on any gig page.
        </p>
      </header>

      <section aria-label="Map of rehearsal studios" className="card stack map-card">
        <VenueMap pins={pins} height={440} cluster={false} title="Pins marked as on the street rather than the building are approximate" />
      </section>

      {ORDER.map((kind) => {
        const group = studios.filter((s) => s.kind === kind);
        if (group.length === 0) return null;
        return (
          <section key={kind} aria-labelledby={kind} className="stack">
            <h2 id={kind} className="h2">{KIND_LABEL[kind]}</h2>
            <div className="grid-2">
              {group.map((s) => <StudioCard key={s.slug} s={s} />)}
            </div>
          </section>
        );
      })}
    </main>
  );
}

function StudioCard({ s }: { s: Studio }) {
  return (
    <article id={s.slug} className="card stack" style={{ scrollMarginTop: 90 }}>
      <header className="stack" style={{ gap: 6 }}>
        <h3 style={{ margin: 0, fontSize: 22 }}>{s.name}</h3>
        <p className="src">
          {s.address}
          {s.approxPin ? " · map pin is on the street, not the building" : ""}
        </p>
      </header>
      <p style={{ margin: 0 }}>{s.summary}</p>

      <dl className="studio-facts">
        {s.rooms && (<><dt>Rooms</dt><dd>{s.rooms}</dd></>)}
        <dt>Price</dt>
        <dd>
          {s.prices.length > 0
            ? <ul>{s.prices.map((p) => <li key={p}>{p}</li>)}</ul>
            : <span>{s.priceNote}</span>}
        </dd>
        <dt>Included</dt>
        <dd><ul>{s.included.map((x) => <li key={x}>{x}</li>)}</ul></dd>
        {s.extras && s.extras.length > 0 && (<><dt>Extras</dt><dd><ul>{s.extras.map((x) => <li key={x}>{x}</li>)}</ul></dd></>)}
        {s.hours && (<><dt>Hours</dt><dd>{s.hours}</dd></>)}
        <dt>Book</dt>
        <dd>
          {s.book.map((b, i) => (
            <span key={b.href}>
              {i > 0 && " · "}
              <a href={b.href} {...(b.href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{b.label}</a>
            </span>
          ))}
        </dd>
      </dl>

      {s.caution && <p className="notice" style={{ margin: 0 }}>{s.caution}</p>}
      <p className="src"><a href={s.source} target="_blank" rel="noopener">Source</a></p>
    </article>
  );
}
