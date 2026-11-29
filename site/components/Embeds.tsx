"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Official embeds only: we never copy a band's photos or videos.
 * YouTube loads as a thumbnail until clicked, so pages stay fast.
 */
export function YouTubeLite({ id, title }: { id: string; title: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className="embed">
      {on ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
          title={title}
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <button onClick={() => setOn(true)} aria-label={`Play: ${title}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
          <span className="play" aria-hidden>▶</span>
        </button>
      )}
    </div>
  );
}

export function SpotifyArtist({ id, name }: { id: string; name: string }) {
  return (
    <iframe
      title={`${name} on Spotify`}
      src={`https://open.spotify.com/embed/artist/${id}?utm_source=tourdates`}
      width="100%"
      height="352"
      loading="lazy"
      style={{ border: 0, borderRadius: 12 }}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    />
  );
}

declare global {
  interface Window { instgrm?: { Embeds: { process: () => void } } }
}

export function InstagramPost({ shortcode }: { shortcode: string }) {
  const ref = useRef<HTMLQuoteElement>(null);
  useEffect(() => {
    const run = () => window.instgrm?.Embeds.process();
    if (window.instgrm) return run();
    if (!document.getElementById("ig-embed-js")) {
      const s = document.createElement("script");
      s.id = "ig-embed-js";
      s.async = true;
      s.src = "https://www.instagram.com/embed.js";
      s.onload = run;
      document.body.appendChild(s);
    }
  }, [shortcode]);
  const url = `https://www.instagram.com/p/${shortcode}/`;
  return (
    <blockquote ref={ref} className="instagram-media" data-instgrm-permalink={url} data-instgrm-version="14"
      style={{ background: "#fff", border: 0, margin: 0, minWidth: 280, width: "100%" }}>
      <a href={url} target="_blank" rel="noopener">View this post on Instagram</a>
    </blockquote>
  );
}
