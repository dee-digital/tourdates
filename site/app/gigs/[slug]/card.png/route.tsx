import { ImageResponse } from "next/og";
import { getGig } from "@/lib/queries";
import { headline } from "@/lib/gigview";
import { entryLabel, longDate, timeRange } from "@/lib/format";

export const revalidate = 86400;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#22303A";
const SUN = "#FF7A33";
const SAND = "#F7F4EC";
const SEA = "#1F7A8C";

/**
 * A simple card per gig: act, venue, date. Used as the gig's social preview and as the
 * image in its structured data, which Google asks for on events. Drawn from our own data,
 * so no one else's photos are involved.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const g = await getGig((await params).slug);
  if (!g) return new Response("Not found", { status: 404 });

  const { main: act, sub: rawSub } = headline(g);
  // Some listings name the event after the venue ("The Shack Live Music Club"); don't print it twice.
  const venue = g.venue_name.split(" (")[0];
  const sub = rawSub && rawSub.trim().toLowerCase() !== venue.trim().toLowerCase() ? rawSub : null;
  const when = g.event_date ? longDate(g.event_date) : "Date to be confirmed";
  const time = timeRange(g.start_time, g.end_time);
  const entry = entryLabel(g);
  // Long bills get a smaller headline so the card never overflows.
  const titleSize = act.length > 58 ? 56 : act.length > 34 ? 72 : 92;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column",
        background: SAND, color: INK, fontFamily: "sans-serif", padding: "64px 72px",
        borderTop: `18px solid ${SUN}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 800 }}>
          <div style={{ width: 22, height: 22, borderRadius: 22, background: SUN }} />
          <div style={{ display: "flex" }}>tourdates</div>
          <div style={{ display: "flex", color: SEA, marginLeft: -6 }}>.info</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 18 }}>
          <div style={{ fontSize: 34, fontWeight: 700, color: SEA, textTransform: "uppercase", letterSpacing: 1 }}>
            {when}
          </div>
          <div style={{ fontSize: titleSize, fontWeight: 800, lineHeight: 1.05 }}>{act}</div>
          {sub && <div style={{ fontSize: 34, color: SEA }}>{sub}</div>}
          <div style={{ fontSize: 38, color: INK }}>{`${venue} · ${g.suburb}`}</div>
        </div>

        <div style={{ display: "flex", gap: 14, marginTop: 34 }}>
          {[time, entry].filter(Boolean).map((t) => (
            <Tag key={t} text={t as string} accent={t === entry && g.is_free === true} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}

function Tag({ text, accent }: { text: string; accent?: boolean }) {
  return (
    <div style={{ display: "flex", padding: "12px 22px", fontSize: 30, fontWeight: 700,
      background: accent ? SUN : "#FFFFFF", color: INK, border: `2px solid ${accent ? SUN : "#E3DED2"}` }}>
      {text}
    </div>
  );
}
