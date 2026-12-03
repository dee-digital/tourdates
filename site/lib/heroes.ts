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
    src: "https://images.unsplash.com/photo-1722249218194-670990edc703",
    alt: "Manly Beach, with its Norfolk pines along the shore, on Sydney's Northern Beaches",
    place: "Manly Beach",
    credit: { name: "Dominic Kurniawan Suryaputra", url: "https://unsplash.com/@d_ks11" },
    source: { label: "Unsplash", url: "https://unsplash.com/photos/a-beach-that-has-a-lot-of-trees-on-it-Ww17i4C5soI" },
  },
};

/** An Unsplash image URL at a given width (Unsplash resizes and picks WebP/AVIF itself). */
export function heroSrc(h: Hero, w: number): string {
  return `${h.src}?w=${w}&q=70&auto=format&fit=crop`;
}
