/**
 * The one sponsor shown in the gig list (home page and /gigs), after the first couple of days.
 * Set SPONSOR to null to take it down. Wording is taken from the brand's own site.
 */
export type Sponsor = {
  name: string;
  tagline: string;
  detail: string;
  /** Where to find it on the beaches, if anywhere. */
  local?: string;
  cta: { label: string; url: string };
  /** Shown small under the card, e.g. a responsible-drinking line. */
  fine?: string;
};

export const SPONSOR: Sponsor | null = {
  name: "Aw yeah",
  tagline: "Cold. Dry. Refreshing. Best enjoyed with mates.",
  detail: "All-Dayer, 4.2% · an easy-drinking blonde, Aussie owned and brewed",
  local: "On the beaches at Winona Wine, Manly",
  cta: { label: "Where to buy", url: "https://awyeah.com.au/stockists/" },
  fine: "18+ · Drink responsibly",
};
