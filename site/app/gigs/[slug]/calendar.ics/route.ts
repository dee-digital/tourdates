import { getGig } from "@/lib/queries";
import { icsCalendar, icsEvent } from "@/lib/calendar";

/** A one-event calendar file (Apple Calendar, Outlook desktop and most phones open it directly). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const g = await getGig((await params).slug);
  if (!g || !g.event_date) return new Response("Not found", { status: 404 });
  return new Response(icsCalendar([icsEvent(g)]), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${g.slug}.ics"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
