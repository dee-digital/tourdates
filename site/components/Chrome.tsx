import Link from "@/components/Link";
import { totals } from "@/lib/queries";
import { longDate, plural } from "@/lib/format";
import { coverage, liveRegions, regionPath } from "@/lib/regions";
import { REHEARSAL_REGIONS } from "@/lib/rehearsal";

export function JsonLd({ data }: { data: object | object[] }) {
  const items = (Array.isArray(data) ? data : [data]).filter((d) => Object.keys(d).length);
  return (
    <>
      {items.map((d, i) => (
        <script key={i} type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(d).replace(/</g, "\\u003c") }} />
      ))}
    </>
  );
}

export async function Header() {
  const regions = await liveRegions();
  // One region: link straight to it. Several: the city page (or the first city) lists them.
  const areaLink = regions.length === 1 ? regionPath(regions[0]) : regions.length ? `/${regions[0].city_slug}` : "/";
  const areaName = regions.length === 1 ? regions[0].name : "Areas";
  const rehearse = regions.find((r) => REHEARSAL_REGIONS.includes(r.slug));
  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="logo">tourdates<span>.info</span></Link>
        <form action="/search" className="search" role="search">
          <label className="search" style={{ flex: 1 }}>
            <span className="sr">Search artists and venues</span>
            <input type="search" name="q" placeholder="Search artists, venues, suburbs" />
          </label>
        </form>
        <nav className="nav" aria-label="Main">
          <Link href="/gigs">Gigs</Link>
          <Link href="/venues">Venues</Link>
          <Link href="/artists">Artists</Link>
          <Link href="/genres">Genres</Link>
          {rehearse && (
            <Link href={`${regionPath(rehearse)}/rehearsal-studios`}><span className="long">Rehearsal Spaces</span><span className="short" aria-hidden="true">Rehearse</span></Link>
          )}
          <Link href={areaLink}><span className="long">{areaName}</span><span className="short" aria-hidden="true">Area</span></Link>
        </nav>
      </div>
    </header>
  );
}

export async function Freshness() {
  const t = await totals();
  if (!t?.last_checked) return null;
  return (
    <div className="freshness">
      Checked weekly against {plural(t.sources, "venue and ticketing source")} · updated {longDate(t.last_checked)}
    </div>
  );
}

export async function Footer() {
  const regions = await liveRegions();
  const places = regions.map((r) => r.place ?? r.name);
  const placeList = places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}` : places[0] ?? "these areas";
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p style={{ margin: 0 }}>
          <b>tourdates.info</b> lists live music {coverage(regions)},
          compiled every week from venue websites, ticketing pages and official Instagram accounts.
          Every listing links to where we found it.
        </p>
        <p style={{ margin: 0 }}>
          <Link href="/about">How the listings work</Link> · <Link href="/llms.txt">llms.txt</Link> ·{" "}
          <Link href="/sitemap.xml">Sitemap</Link>
        </p>
        <p className="ack" style={{ margin: 0 }}>
          We acknowledge the Traditional Custodians of the land and waters of {placeList}, and pay our
          respects to Elders past and present.
        </p>
      </div>
    </footer>
  );
}

export function Crumbs({ items }: { items: { name: string; path?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      {items.map((it, i) => (
        <span key={i} style={{ display: "flex", gap: 8 }}>
          {i > 0 && <span aria-hidden>/</span>}
          {it.path ? <Link href={it.path}>{it.name}</Link> : <span aria-current="page">{it.name}</span>}
        </span>
      ))}
    </nav>
  );
}

export function Stat({ value, label, accent }: { value: string | number; label: string; accent?: boolean }) {
  return (
    <div className="stat">
      <b className={accent ? "accent" : undefined}>{value}</b>
      <span>{label}</span>
    </div>
  );
}
