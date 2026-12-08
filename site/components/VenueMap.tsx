"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";

export type MapPin = {
  slug: string;
  name: string;
  suburb: string;
  lat: number;
  lng: number;
  upcoming?: number;
  /** Shown under the name in the popup, e.g. the next gig. */
  note?: string | null;
  /** Where the popup's name links to. Defaults to the venue's page. */
  href?: string;
};

/**
 * Venues on a map. Leaflet with OpenStreetMap tiles: no API key, no account, nothing to pay.
 * Loaded only in the browser (Leaflet needs a real DOM) and only once the map scrolls into
 * view, so it costs nothing on pages where nobody looks at it.
 */
export default function VenueMap({
  pins, height = 420, zoom, title, focus, highlight, cluster: clusterPins = true, center,
}: {
  pins: MapPin[];
  height?: number;
  zoom?: number;
  title?: string;
  /** Slug of a venue to zoom to and open, when the reader picks one from a list beside the map. */
  focus?: string | null;
  /** Slug of the venue the page is about: drawn as the main pin, above the others. */
  highlight?: string;
  /** Group nearby pins into numbered clusters (default). Off for a small "around here" map. */
  cluster?: boolean;
  /** Centre the map here at `zoom` instead of fitting every pin in. */
  center?: [number, number];
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<Map<string, Marker>>(new Map());
  const cluster = useRef<{ zoomToShowLayer: (m: Marker, cb: () => void) => void } | null>(null);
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
      const { MarkerClusterGroup } = pins.length > 1 && clusterPins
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
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      }).addTo(m);

      const icon = (n?: number, here?: boolean) =>
        L.divIcon({
          className: "pin-wrap",
          html: `<span class="pin${here ? " here" : n ? "" : " quiet"}"></span>`,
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

      cluster.current = group === m ? null : (group as never);

      for (const p of pins) {
        const marker = L.marker([p.lat, p.lng],
          { icon: icon(p.upcoming, p.slug === highlight), title: p.name, alt: p.name, gigs: p.upcoming ?? 0,
            zIndexOffset: p.slug === highlight ? 1000 : 0 } as never);
        markers.current.set(p.slug, marker);
        marker
          .addTo(group as never)
          .bindPopup(
            `<a class="pop-name" href="${esc(p.href ?? `/venues/${p.slug}`)}">${esc(p.name)}</a>` +
            `<span class="pop-sub">${esc(p.suburb)}</span>` +
            (p.note ? `<span class="pop-note">${esc(p.note)}</span>` : "") +
            (p.upcoming ? `<span class="pop-n">${p.upcoming} gig${p.upcoming === 1 ? "" : "s"} coming up</span>` : ""),
          );
      }

      if (group !== m) m.addLayer(group as never);
      if (center) m.setView(center, zoom ?? 15);
      else if (pins.length === 1) m.setView([pins[0].lat, pins[0].lng], zoom ?? 15);
      else m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [34, 34] });
    })();

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      markers.current.clear();
      cluster.current = null;
    };
  }, [visible, pins, zoom]);

  // Picking a venue from the list beside the map: open its pin, splitting its cluster first.
  useEffect(() => {
    const m = map.current;
    const marker = focus ? markers.current.get(focus) : null;
    if (!m || !marker) return;
    const open = () => {
      m.setView(marker.getLatLng(), Math.max(m.getZoom(), 15), { animate: true });
      marker.openPopup();
    };
    if (cluster.current) cluster.current.zoomToShowLayer(marker, open);
    else open();
  }, [focus]);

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
