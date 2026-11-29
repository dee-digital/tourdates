import { getGig } from "@/lib/queries";
import { SITE_URL } from "@/lib/format";

function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function stamp(date: string, time: string): string {
  return `${date.replace(/-/g, "")}T${time.slice(0, 5).replace(":", "")}00`;
}

function nextDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** A one-event calendar file. Times are Sydney local; gigs with no listed time become all-day events. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const g = await getGig((await params).slug);
  if (!g || !g.event_date) return new Response("Not found", { status: 404 });
  const url = `${SITE_URL}/gigs/${g.slug}`;
  const acts = g.artists.map((a) => a.name).join(", ");
  let when: string[];
  if (g.start_time) {
    const endDate = g.end_time && g.end_time < g.start_time ? nextDay(g.event_date) : g.event_date;
    const end = g.end_time ?? `${String((Number(g.start_time.slice(0, 2)) + 3) % 24).padStart(2, "0")}${g.start_time.slice(2)}`;
    const endDay = !g.end_time && Number(g.start_time.slice(0, 2)) + 3 >= 24 ? nextDay(g.event_date) : endDate;
    when = [`DTSTART;TZID=Australia/Sydney:${stamp(g.event_date, g.start_time)}`, `DTEND;TZID=Australia/Sydney:${stamp(endDay, end)}`];
  } else {
    when = [`DTSTART;VALUE=DATE:${g.event_date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${nextDay(g.event_date).replace(/-/g, "")}`];
  }
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//tourdates.info//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${g.slug}@tourdates.info`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    ...when,
    `SUMMARY:${esc(acts ? `${acts} at ${g.venue_name}` : g.title)}`,
    `LOCATION:${esc(`${g.venue_name}, ${g.suburb} NSW`)}`,
    `DESCRIPTION:${esc(`${g.title}${g.entry_text ? ` · ${g.is_free ? "Free" : g.entry_text}` : ""}\n${url}`)}`,
    `URL:${url}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${g.slug}.ics"`,
    },
  });
}
