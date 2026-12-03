/**
 * Banner photos for each region's home heading. Free-licence photos only, credited on the page.
 * Unsplash photos are shown straight from Unsplash's image server (images.unsplash.com), as its
 * licence and guidelines expect, sized with its URL parameters.
 */
export type Hero = {
  /** Base image URL, without size parameters. */
  src: string;
  alt: string;
  place: string;
  credit: { name: string; url: string };
  /** Where the licence and original live. */
  source: { label: string; url: string };
  /** CSS object-position, to keep the interesting part in frame on wide and narrow screens. */
  focus?: string;
};

export const HEROES: Record<string, Hero> = {
  "northern-beaches": {
    src: "https://images.unsplash.com/photo-1710130721562-fd3af3bc4669",
    alt: "Drone view of a sandy beach and clear blue water on Sydney's Northern Beaches",
    place: "Northern Beaches",
    credit: { name: "Laura Bass", url: "https://unsplash.com/@laura_bass" },
    source: { label: "Unsplash", url: "https://unsplash.com/photos/an-aerial-view-of-a-sandy-beach-with-clear-blue-water-dZr-fqkpSLQ" },
  },
};

/** An Unsplash image URL at a given width (Unsplash resizes and picks WebP/AVIF itself). */
export function heroSrc(h: Hero, w: number): string {
  return `${h.src}?w=${w}&q=70&auto=format&fit=crop`;
}
