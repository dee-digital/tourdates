import Link from "@/components/Link";
import RegionGuide from "@/components/RegionGuide";
import { defaultRegion, liveRegions, regionPath, coverage } from "@/lib/regions";
import { JsonLd } from "@/components/Chrome";
import { siteLd } from "@/lib/jsonld";
import { HEROES, heroSrc } from "@/lib/heroes";

export const revalidate = 3600;

/** The home page is the first live region's guide; once there are several, it also offers the others. */
export default async function Home() {
  const [region, regions] = await Promise.all([defaultRegion(), liveRegions()]);
  if (!region) return <main className="wrap"><h1 className="title">Gig guide coming soon</h1></main>;
  const others = regions.filter((r) => r.slug !== region.slug);
  const hero = HEROES[region.slug];
  return (
    <main className="wrap home">
      <JsonLd data={siteLd(`Live music and gigs ${coverage(regions, false)}`,
        `Every gig ${coverage(regions)} in one place, checked weekly against the venues\u2019 own listings.`)} />
      <RegionGuide
        region={region}
        heading={
          <header className={hero ? "intro hero-banner" : "intro"}>
            {hero && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- served and resized by Unsplash */}
                <img className="hero-img" src={heroSrc(hero, 1600)} alt={hero.alt} fetchPriority="high"
                  srcSet={[800, 1200, 1600, 2400].map((w) => `${heroSrc(hero, w)} ${w}w`).join(", ")}
                  sizes="(max-width: 1240px) 100vw, 1200px" style={hero.focus ? { objectPosition: hero.focus } : undefined} />
                <Link className="hero-map-btn" href="/venues?view=map">View map</Link>
                <p className="hero-credit">
                  {hero.place} · Photo by <a href={hero.credit.url} target="_blank" rel="noopener">{hero.credit.name}</a> on{" "}
                  <a href={hero.source.url} target="_blank" rel="noopener">{hero.source.label}</a>
                </p>
              </>
            )}
            <h1 className="display">What&apos;s on <b>{region.nickname ?? region.name}</b></h1>
            {region.intro && <p className="lede">{region.intro}</p>}
            {others.length > 0 && (
              <p className="region-pick">
                Also covering{" "}
                {others.map((r, i) => (
                  <span key={r.slug}>{i ? ", " : ""}<Link href={regionPath(r)}>{r.name}</Link></span>
                ))}
              </p>
            )}
          </header>
        }
      />
    </main>
  );
}
