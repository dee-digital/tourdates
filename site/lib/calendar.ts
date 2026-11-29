/** Calendar links and files for a gig. Pure: used by the .ics route and the Add to calendar menus. */
import type { Gig } from "./queries";
import { SITE_URL } from "./format";

export type CalGig = Pick<Gig, "slug" | "title" | "event_date" | "start_time" | "end_time" | "venue_name"
  | "suburb" | "entry_text" | "is_free" | "artists">;

const TZ = "Australia/Sydney";
const DEFAULT_HOURS = 3; // when a venue lists a start but no finish

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "+11:00" in summer, "+10:00" in winter, for that date in Sydney. */
function sydneyOffset(date: string, time: string): string {
  const probe = new Date(`${date}T${time}Z`);
  const name = new Intl.DateTimeFormat("en-AU", { timeZone: TZ, timeZoneName: "longOffset" })
    .formatToParts(probe).find((p) => p.type === "timeZoneName")?.value ?? "GMT+11:00";
  const m = name.match(/([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+11:00";
}

export type CalTimes =
  | { allDay: true; startDate: string; endDate: string }
  | { allDay: false; startDate: string; start: string; endDate: string; end: string };

/** Local Sydney start and end. Gigs with no listed time become all-day events. */
export function calTimes(g: CalGig): CalTimes | null {
  if (!g.event_date) return null;
  if (!g.start_time) return { allDay: true, startDate: g.event_date, endDate: addDays(g.event_date, 1) };
  const start = g.start_time.slice(0, 5);
  let end: string;
  let endDate = g.event_date;
  if (g.end_time) {
    end = g.end_time.slice(0, 5);
    if (end <= start) endDate = addDays(g.event_date, 1); // finishes after midnight
  } else {
    const h = Number(start.slice(0, 2)) + DEFAULT_HOURS;
    end = `${String(h % 24).padStart(2, "0")}${start.slice(2)}`;
    if (h >= 24) endDate = addDays(g.event_date, 1);
  }
  return { allDay: false, startDate: g.event_date, start, endDate, end };
}

export function calSummary(g: CalGig): string {
  const acts = g.artists.map((a) => a.name);
  const who = acts.length > 3 ? `${acts.slice(0, 3).join(", ")} + more` : acts.join(", ");
  return who ? `${who} at ${g.venue_name.split(" (")[0]}` : g.title;
}

export function calDetails(g: CalGig): string {
  const entry = g.is_free ? "Free entry" : g.entry_text ? `Entry: ${g.entry_text}` : "";
  const time = g.start_time ? "" : "Time not listed yet: check the gig page before you go.";
  const acts = g.artists.map((a) => a.name).join(", ");
  const title = g.title.trim().toLowerCase() === acts.trim().toLowerCase() ? "" : g.title;
  return [title, entry, time, `${SITE_URL}/gigs/${g.slug}`].filter(Boolean).join("\n");
}

export function calLocation(g: CalGig): string {
  return `${g.venue_name.split(" (")[0]}, ${g.suburb} NSW`;
}

const compact = (date: string, time?: string) =>
  date.replace(/-/g, "") + (time ? `T${time.replace(":", "")}00` : "");

export function googleCalendarUrl(g: CalGig): string | null {
  const t = calTimes(g);
  if (!t) return null;
  const dates = t.allDay
    ? `${compact(t.startDate)}/${compact(t.endDate)}`
    : `${compact(t.startDate, t.start)}/${compact(t.endDate, t.end)}`;
  const p = new URLSearchParams({
    action: "TEMPLATE", text: calSummary(g), dates, details: calDetails(g), location: calLocation(g),
  });
  if (!t.allDay) p.set("ctz", TZ);
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** Outlook.com and Microsoft 365 on the web. */
export function outlookCalendarUrl(g: CalGig, office = false): string | null {
  const t = calTimes(g);
  if (!t) return null;
  const p = new URLSearchParams({
    path: "/calendar/action/compose", rru: "addevent",
    subject: calSummary(g), body: calDetails(g), location: calLocation(g),
  });
  if (t.allDay) {
    p.set("startdt", t.startDate);
    p.set("enddt", t.endDate);
    p.set("allday", "true");
  } else {
    p.set("startdt", `${t.startDate}T${t.start}:00${sydneyOffset(t.startDate, t.start)}`);
    p.set("enddt", `${t.endDate}T${t.end}:00${sydneyOffset(t.endDate, t.end)}`);
  }
  return `https://${office ? "outlook.office.com" : "outlook.live.com"}/calendar/0/action/compose?${p}`;
}

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines over 75 octets, as the iCalendar spec asks. */
const bytes = (s: string) => new TextEncoder().encode(s).length;

function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (bytes(rest) > 75) {
    let cut = 75;
    while (bytes(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

const VTIMEZONE = [
  "BEGIN:VTIMEZONE", "TZID:Australia/Sydney",
  "BEGIN:STANDARD", "DTSTART:19700405T030000", "RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU",
  "TZOFFSETFROM:+1100", "TZOFFSETTO:+1000", "TZNAME:AEST", "END:STANDARD",
  "BEGIN:DAYLIGHT", "DTSTART:19701004T020000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=1SU",
  "TZOFFSETFROM:+1000", "TZOFFSETTO:+1100", "TZNAME:AEDT", "END:DAYLIGHT",
  "END:VTIMEZONE",
];

/** One VEVENT; several go into a feed. */
export function icsEvent(g: CalGig, stamp = new Date()): string[] {
  const t = calTimes(g);
  if (!t) return [];
  const when = t.allDay
    ? [`DTSTART;VALUE=DATE:${compact(t.startDate)}`, `DTEND;VALUE=DATE:${compact(t.endDate)}`]
    : [`DTSTART;TZID=${TZ}:${compact(t.startDate, t.start)}`, `DTEND;TZID=${TZ}:${compact(t.endDate, t.end)}`];
  const url = `${SITE_URL}/gigs/${g.slug}`;
  return [
    "BEGIN:VEVENT",
    `UID:${g.slug}@tourdates.info`,
    `DTSTAMP:${stamp.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    ...when,
    `SUMMARY:${esc(calSummary(g))}`,
    `LOCATION:${esc(calLocation(g))}`,
    `DESCRIPTION:${esc(calDetails(g))}`,
    `URL:${url}`,
    "END:VEVENT",
  ];
}

export function icsCalendar(events: string[][], name?: string): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//tourdates.info//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    ...(name ? [`X-WR-CALNAME:${esc(name)}`, `X-WR-TIMEZONE:${TZ}`] : []),
    ...VTIMEZONE,
    ...events.flat(),
    "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
