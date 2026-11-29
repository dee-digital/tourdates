import Link from "next/link";
import RegionGuide from "@/components/RegionGuide";
import { defaultRegion, liveRegions, regionPath } from "@/lib/regions";

export const revalidate = 3600;

/** The home page is the first live region's guide; once there are several, it also offers the others. */
export default async function Home() {
  const [region, regions] = await Promise.all([defaultRegion(), liveRegions()]);
  if (!region) return <main className="wrap"><h1 className="title">Gig guide coming soon</h1></main>;
  const others = regions.filter((r) => r.slug !== region.slug);
  return (
    <main className="wrap home">
      <RegionGuide
        region={region}
        heading={
          <header className="intro">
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
