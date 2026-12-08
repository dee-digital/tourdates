/**
 * Rehearsal rooms by region: hand-researched, not crawled. Prices are as each studio publishes
 * them on the date in `checked`; where a studio doesn't publish a price we say so rather than guess.
 */

export type StudioKind = "rehearsal" | "recording" | "council";

export type Studio = {
  slug: string;
  name: string;
  kind: StudioKind;
  suburb: string;
  address: string;
  lat: number;
  lng: number;
  /** True when the pin is on the street rather than the building. */
  approxPin?: boolean;
  summary: string;
  rooms?: string;
  /** Price lines exactly as the studio publishes them. Empty when it doesn't publish prices. */
  prices: string[];
  priceNote?: string;
  included: string[];
  extras?: string[];
  hours?: string;
  book: { label: string; href: string }[];
  /** Anything a band should know before relying on the listing. */
  caution?: string;
  source: string;
};

export const REHEARSAL_CHECKED = "8 December 2026";

const NORTHERN_BEACHES: Studio[] = [
  {
    slug: "housefox-studios",
    name: "Housefox Studios",
    kind: "rehearsal",
    suburb: "Brookvale",
    address: "19 Orchard Road, Brookvale NSW 2100",
    lat: -33.76545, lng: 151.27180, approxPin: true,
    summary: "The biggest dedicated rehearsal studio on the beaches: four acoustically treated rooms with flat-load access, open until midnight every day.",
    rooms: "Studio A 30 m², Studio B 32 m², Studio C 26 m², Studio D 65 m² (with a 6.5 m mirror and changing area)",
    prices: [],
    priceNote: "Prices aren't published on the website; they're shown when you book online, or call.",
    included: ["PA system in every room", "Drum kit in every room (5-piece in A to C, 6-piece in D), without cymbals", "Four JBL foldback monitors in Studio D"],
    extras: ["Cymbals, guitar amps, bass amps and speaker quad boxes can be added when booking", "Secure band storage"],
    hours: "Every day, 9am to midnight",
    book: [
      { label: "Book online", href: "https://housefoxstudios.com.au/book-rehearsal" },
      { label: "(02) 9939 3708", href: "tel:+61299393708" },
    ],
    caution: "48 hours' notice to cancel or rebook, or the full fee applies.",
    source: "https://housefoxstudios.com.au/rehearsal-studio-sydney-northern-beaches",
  },
  {
    slug: "ear-candy-music",
    name: "Ear Candy Music",
    kind: "rehearsal",
    suburb: "Brookvale",
    address: "53 Orchard Road, Brookvale NSW 2100",
    lat: -33.76515, lng: 151.27280, approxPin: true,
    summary: "Four air-conditioned rehearsal rooms with a shared kitchen and lounge, plus gear hire and storage cages.",
    rooms: "Orange Room 33 m² (high ceiling), Red Room 33 m², Yellow Room 18 m², Purple Room (mid-sized, up a short flight of stairs)",
    prices: [
      "Weekdays before 6pm: $25 an hour, or $80 for 4 hours",
      "Weekdays from 6pm: $35 an hour, or $80 for a 6–9pm or 9pm–midnight session",
      "Weekends and public holidays: $35 an hour, or $80 for 3 hours",
    ],
    included: ["PA with JBL speakers and foldback, Soundcraft mixer", "Four vocal mics with leads and stands"],
    extras: ["Drum kit, with or without cymbals: $20", "Marshall JCM800 head and cab: $10", "Fender Rumble 150W bass combo: $10", "Storage cage: $30 a week, or $15 a week with a standing weekly booking"],
    book: [
      { label: "0414 720 049", href: "tel:+61414720049" },
      { label: "robin@earcandymusic.com.au", href: "mailto:robin@earcandymusic.com.au" },
    ],
    caution: "Parts of their website haven't been updated in years, so call to confirm rooms and prices before you book.",
    source: "https://www.earcandymusic.com.au/fees/",
  },
  {
    slug: "jaminajar-music-production",
    name: "Jaminajar Music Production",
    kind: "rehearsal",
    suburb: "Collaroy Plateau",
    address: "139A Fuller Street, Collaroy Plateau",
    lat: -33.72691, lng: 151.28790, approxPin: true,
    summary: "The live room of a recording studio, hired out for rehearsals: about 35 m², soundproofed, air-conditioned and acoustically treated. The cheapest rate we found, and the only proper room between Brookvale and Mona Vale.",
    rooms: "One room, about 35 m², up to 8 people",
    prices: ["From $33 an hour (no GST), 2-hour minimum ($66)", "3 hours $90, 4 hours $110"],
    included: ["Vocal PA: four QSC K8 speakers, Allen & Heath ZED-12FX mixer", "Shure Beta 57 and Beta 58 mics"],
    extras: ["Whole recording studio, with or without an engineer: from $121 an hour"],
    hours: "Every day, 9am to 10pm (rehearsals finish by 10pm)",
    book: [{ label: "Book on Tagvenue", href: "https://www.tagvenue.com/au/rooms/sydney/34246/jaminajar-music-production/band-rehearsal-studio" }],
    caution: "The listing doesn't say whether a drum kit or amps are included; ask when you book. Free on-site parking for 4 cars.",
    source: "https://www.tagvenue.com/au/rooms/sydney/34246/jaminajar-music-production/band-rehearsal-studio",
  },
  {
    slug: "northern-beaches-drum-school",
    name: "Northern Beaches Drum School",
    kind: "rehearsal",
    suburb: "Brookvale",
    address: "34/42 Wattle Road, Brookvale NSW 2100",
    lat: -33.76763, lng: 151.27437,
    summary: "A drum school that rents its rehearsal room out by request: air-conditioned, with a reception and lounge area.",
    prices: ["$50 for 2 hours"],
    included: ["Air-conditioning and heating", "Lounge area and private amenities"],
    extras: ["Drum kit hire: $10"],
    book: [
      { label: "0413 088 783", href: "tel:+61413088783" },
      { label: "nbdrumschool@icloud.com", href: "mailto:nbdrumschool@icloud.com" },
    ],
    caution: "Bookings are by request, not online. Hours and the rest of the gear aren't listed.",
    source: "https://www.northernbeachesdrumschool.com.au/service-page/rehearsal-room-hire-request-only",
  },
  {
    slug: "the-factory-studios",
    name: "The Factory Studios",
    kind: "recording",
    suburb: "Mona Vale",
    address: "6/45 Bassett Street, Mona Vale NSW 2103",
    lat: -33.67403, lng: 151.30963,
    summary: "A recording studio with room for 15. It doesn't advertise rehearsals, but it's the only music studio we found in Pittwater, so it's worth asking.",
    prices: ["From $500 a day, 2-hour minimum"],
    included: ["PA system", "Grand piano, acoustic and electric guitars, amps"],
    hours: "Listed as 9am to midnight every day",
    book: [{ label: "Enquire on Tagvenue", href: "https://www.tagvenue.com/au/rooms/mona-vale/95998/the-factory-studios/recording-studio" }],
    source: "https://www.tagvenue.com/au/rooms/mona-vale/95998/the-factory-studios/recording-studio",
  },
  {
    slug: "the-rooftop-studio",
    name: "The Rooftop Studio",
    kind: "recording",
    suburb: "Manly",
    address: "21 Sydney Road, Manly NSW 2095",
    lat: -33.79712, lng: 151.28655, approxPin: true,
    summary: "An acoustically treated recording and production room with a private rooftop terrace, a few minutes from the ferry. Better suited to writing and recording than full-band rehearsals.",
    prices: ["$125 an hour (plus GST)"],
    included: ["Acoustically treated room", "6-channel XLR snake for recording indoors or on the terrace"],
    hours: "Weekdays 8am to 7pm, weekends 9am to 7pm",
    book: [{ label: "Creative Spaces listing", href: "https://www.creativespaces.net.au/space/the-rooftop-studio" }],
    source: "https://www.creativespaces.net.au/space/the-rooftop-studio",
  },
  {
    slug: "avalon-creative-space",
    name: "Avalon Creative Space",
    kind: "council",
    suburb: "Avalon Beach",
    address: "32 Old Barrenjoey Road, Avalon Beach NSW 2107 (at Avalon Golf Course)",
    lat: -33.64051, lng: 151.32978,
    summary: "A council workshop that lists rehearsal among its uses. Cheap and roomy, but not soundproofed, so it suits acoustic acts and choirs better than a loud band.",
    rooms: "Workshop 1: 11.1 × 5.2 m (57.5 m²)",
    prices: ["$30 an hour, 1.5-hour minimum", "$50 for a half day (up to 3 hours)", "$80 for a day (up to 6 hours)"],
    included: ["Tables and chairs, dimmable lights", "Kitchenette, storage and toilet in the foyer"],
    book: [{ label: "Apply to Northern Beaches Council", href: "https://www.northernbeaches.nsw.gov.au/things-to-do/arts-and-culture/creative-spaces-and-studios/avalon-creative-space" }],
    caution: "Bookings go through a council application; 2027 applications are open.",
    source: "https://www.northernbeaches.nsw.gov.au/things-to-do/arts-and-culture/creative-spaces-and-studios/avalon-creative-space",
  },
  {
    slug: "mona-vale-performance-space",
    name: "Mona Vale Performance Space",
    kind: "council",
    suburb: "Mona Vale",
    address: "Mona Vale Public School, Mona Vale NSW 2103",
    lat: -33.67695, lng: 151.30062,
    summary: "A new performance hall at Mona Vale Public School, hired out by the council for rehearsals and performances outside school hours.",
    rooms: "Stage for up to 30, tiered seating for about 150",
    prices: [],
    priceNote: "The council doesn't publish the hire fees; ask when you enquire.",
    included: ["Stage lighting and audio system", "Projector and screen, hearing loop", "Green room with stage access, kitchenette"],
    hours: "Weekday evenings, weekends and school holidays",
    book: [
      { label: "Enquire with the council", href: "https://www.northernbeaches.nsw.gov.au/community/community-centres-and-venues/hire-mona-vale-performance-space-outside-school-hours" },
      { label: "1300 434 434", href: "tel:1300434434" },
    ],
    source: "https://www.northernbeaches.nsw.gov.au/community/community-centres-and-venues/hire-mona-vale-performance-space-outside-school-hours",
  },
];

const BY_REGION: Record<string, Studio[]> = { "northern-beaches": NORTHERN_BEACHES };

export function rehearsalStudios(regionSlug: string): Studio[] {
  return BY_REGION[regionSlug] ?? [];
}

export const REHEARSAL_REGIONS = Object.keys(BY_REGION);

export const KIND_LABEL: Record<StudioKind, string> = {
  rehearsal: "Rehearsal studios",
  recording: "Recording studios that may hire out a room",
  council: "Council halls (cheap, not soundproofed)",
};
