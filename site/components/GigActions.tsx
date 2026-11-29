"use client";

import { useState } from "react";

/** Directions, add to calendar and share: what people actually do when planning a night out. */
export default function GigActions({ url, title, text, mapsUrl, icsPath }: {
  url: string; title: string; text: string; mapsUrl: string; icsPath: string;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch { /* cancelled */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  }

  return (
    <div className="gig-actions">
      <a className="act" href={mapsUrl} target="_blank" rel="noopener">Directions</a>
      <a className="act" href={icsPath}>Add to calendar</a>
      <button type="button" className="act" onClick={share}>Share</button>
      <button type="button" className="act" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
    </div>
  );
}
