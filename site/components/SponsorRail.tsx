import type { Sponsor } from "@/lib/sponsor";

/**
 * The sponsor as a tall banner beside the gig list on wide screens. It plays three frames on a loop:
 * the headline on its own, then the product, then the details with a button. The whole banner is one
 * link; hovering or focusing it pauses the loop, and with reduced motion it simply shows the last frame.
 */
export default function SponsorRail({ s }: { s: Sponsor }) {
  return (
    <aside className="sponsor-rail" aria-label={`Sponsored: ${s.name}`}>
      <a className="rail-link" href={s.cta.url} target="_blank" rel="sponsored noopener"
        aria-label={`${s.headline} ${s.tagline} ${s.local ?? ""} ${s.cta.label} (opens ${s.name}'s site)`}>
        <p className="rail-label">Supported by {s.name}</p>
        <div className="rail-frames" aria-hidden="true">
          <div className="rail-frame f1">
            <p className="rail-headline">{s.headline.split(" ").map((w, i) => <span key={i}>{w}</span>)}</p>
          </div>
          {s.image && (
            <div className="rail-frame f2">
              <picture>
                <source srcSet={s.image.src} type="image/webp" />
                {/* eslint-disable-next-line @next/next/no-img-element -- small static product shot */}
                <img src={s.image.fallback} alt="" width={s.image.width} height={s.image.height} loading="lazy" />
              </picture>
            </div>
          )}
          <div className="rail-frame f3">
            {s.image && (
              <picture className="rail-can">
                <source srcSet={s.image.src} type="image/webp" />
                {/* eslint-disable-next-line @next/next/no-img-element -- small static product shot */}
                <img src={s.image.fallback} alt="" width={s.image.width} height={s.image.height} loading="lazy" />
              </picture>
            )}
            <p className="rail-small-headline">{s.headline}</p>
            <p className="rail-tagline">{s.tagline}</p>
            <p className="rail-detail">{s.detail}</p>
            {s.local && <p className="rail-local">{s.local}</p>}
            <span className="rail-cta">{s.cta.label}</span>
          </div>
        </div>
        {s.fine && <p className="rail-fine">{s.fine}</p>}
      </a>
    </aside>
  );
}
