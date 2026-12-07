/**
 * The one sponsor shown in the gig list (home page and /gigs), after the first couple of days.
 * Set SPONSOR to null to take it down. Wording is taken from the brand's own site and can.
 */
export type Sponsor = {
  name: string;
  /** The big line on the card. */
  headline: string;
  tagline: string;
  detail: string;
  /** Where to find it on the beaches, if anywhere. */
  local?: string;
  cta: { label: string; url: string };
  /** Product shot on a transparent background, in public/. */
  image?: { src: string; fallback: string; alt: string; width: number; height: number };
  /** Shown small under the card, e.g. a responsible-drinking line. */
  fine?: string;
};

export const SPONSOR: Sponsor | null = {
  name: "Aw yeah",
  headline: "Wanna Beer?",
  tagline: "Aw yeah All-Dayer. Cold, dry, refreshing. Best enjoyed with mates.",
  detail: "4.2% · an easy-drinking blonde, Aussie owned and brewed",
  local: "On the beaches at Winona Wine, Manly",
  cta: { label: "Where to buy", url: "https://awyeah.com.au/stockists/" },
  image: {
    src: "/sponsors/awyeah-can.webp", fallback: "/sponsors/awyeah-can.png",
    alt: "A can of Aw yeah All-Dayer, 4.2%", width: 360, height: 686,
  },
  fine: "18+ · Drink responsibly",
};
