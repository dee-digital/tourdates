import type { Sponsor } from "@/lib/sponsor";

/** A clearly labelled sponsor card that sits between days in the gig list. */
export default function SponsorCard({ s }: { s: Sponsor }) {
  return (
    <aside className="sponsor" aria-label={`Sponsored: ${s.name}`}>
      <p className="sponsor-label">Supported by</p>
      <div className="sponsor-body">
        <div className="sponsor-text">
          <p className="sponsor-name">{s.name}</p>
          <p className="sponsor-tagline">{s.tagline}</p>
          <p className="sponsor-detail">{s.detail}{s.local ? <><br />{s.local}</> : null}</p>
        </div>
        <a className="sponsor-cta" href={s.cta.url} target="_blank" rel="sponsored noopener">{s.cta.label}</a>
      </div>
      {s.fine && <p className="sponsor-fine">{s.fine}</p>}
    </aside>
  );
}
