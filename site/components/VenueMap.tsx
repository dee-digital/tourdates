"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";

export type MapPin = {
  slug: string;
  name: string;
  suburb: string;
  lat: number;
  lng: number;
  upcoming?: number;
  /** Shown under the name in the popup, e.g. the next gig. */
  note?: string | null;
};

/**
 * Venues on a map. Leaflet with OpenStreetMap tiles: no API key, no account, nothing to pay.
 * Loaded only in the browser (Leaflet needs a real DOM) and only once the map scrolls into
 * view, so it costs nothing on pages where nobody looks at it.
 */
export default function VenueMap({
  pins, height = 420, zoom, title,
}: { pins: MapPin[]; height?: number; zoom?: number; title?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !box.current || map.current || pins.length === 0) return;
    let cancelled = false;

    (async () => {
      const L = (await import("leaflet")).default;
      // Several venues share a street in Brookvale and on The Corso, so group them until you zoom in.
      // The plugin's ESM build exports the class rather than adding L.markerClusterGroup.
      const { MarkerClusterGroup } = pins.length > 1
        ? await import("leaflet.markercluster")
        : { MarkerClusterGroup: null };
      if (cancelled || !box.current) return;

      const m = L.map(box.current, { scrollWheelZoom: false, attributionControl: true });
      map.current = m;

      // On touch screens a one-finger drag should scroll the page, not pan the map,
      // until the reader taps the map to take hold of it.
      if (L.Browser.mobile) {
        m.dragging.disable();
        box.current.classList.add("map-locked");
        m.once("click", () => {
          m.dragging.enable();
          box.current?.classList.remove("map-locked");
        });
      }

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);

      const icon = (n?: number) =>
        L.divIcon({
          className: "pin-wrap",
          html: `<span class="pin${n ? "" : " quiet"}"></span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
          popupAnchor: [0, -14],
        });

      const group = MarkerClusterGroup
        ? new MarkerClusterGroup({
            maxClusterRadius: 34,
            showCoverageOnHover: false,
            spiderfyDistanceMultiplier: 1.6,
            iconCreateFunction: (c) => {
              const gigs = c.getAllChildMarkers().reduce((n, mk) => n + ((mk.options as { gigs?: number }).gigs ?? 0), 0);
              return L.divIcon({
                className: "pin-wrap",
                html: `<span class="pin cluster${gigs ? "" : " quiet"}"><b>${c.getChildCount()}</b></span>`,
                iconSize: [34, 34], iconAnchor: [17, 17],
              });
            },
          })
        : m;

      for (const p of pins) {
        L.marker([p.lat, p.lng], { icon: icon(p.upcoming), title: p.name, alt: p.name, gigs: p.upcoming ?? 0 } as never)
          .addTo(group as never)
          .bindPopup(
            `<a class="pop-name" href="/venues/${p.slug}">${esc(p.name)}</a>` +
            `<span class="pop-sub">${esc(p.suburb)}</span>` +
            (p.note ? `<span class="pop-note">${esc(p.note)}</span>` : "") +
            (p.upcoming ? `<span class="pop-n">${p.upcoming} gig${p.upcoming === 1 ? "" : "s"} coming up</span>` : ""),
          );
      }

      if (group !== m) m.addLayer(group as never);
      if (pins.length === 1) m.setView([pins[0].lat, pins[0].lng], zoom ?? 15);
      else m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [34, 34] });
    })();

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [visible, pins, zoom]);

  if (pins.length === 0) return null;

  return (
    <figure className="map-figure" style={{ height }}>
      <div ref={box} className="map" style={{ height }} aria-label={title ?? "Map of venues"} role="application" />
      {title && <figcaption className="src">{title}</figcaption>}
    </figure>
  );
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
