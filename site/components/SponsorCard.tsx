import type { Sponsor } from "@/lib/sponsor";

/** A clearly labelled sponsor card that sits between days in the gig list. */
export default function SponsorCard({ s }: { s: Sponsor }) {
  return (
    <aside className={`sponsor${s.image ? " has-image" : ""}`} aria-label={`Sponsored: ${s.name}`}>
      <div className="sponsor-text">
        <p className="sponsor-label">Supported by {s.name}</p>
        <p className="sponsor-headline">{s.headline}</p>
        <p className="sponsor-tagline">{s.tagline}</p>
        <p className="sponsor-detail">{s.detail}{s.local ? <><br />{s.local}</> : null}</p>
        <div className="sponsor-foot">
          <a className="sponsor-cta" href={s.cta.url} target="_blank" rel="sponsored noopener">{s.cta.label}</a>
          {s.fine && <span className="sponsor-fine">{s.fine}</span>}
        </div>
      </div>
      {s.image && (
        <a className="sponsor-image" href={s.cta.url} target="_blank" rel="sponsored noopener" tabIndex={-1} aria-hidden="true">
          <picture>
            <source srcSet={s.image.src} type="image/webp" />
            {/* eslint-disable-next-line @next/next/no-img-element -- small static product shot */}
            <img src={s.image.fallback} alt={s.image.alt} width={s.image.width} height={s.image.height} loading="lazy" />
          </picture>
        </a>
      )}
    </aside>
  );
}
