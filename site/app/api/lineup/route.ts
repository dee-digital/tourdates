import { one, query } from "@/lib/db";

/** "Who's in the band?" Line-ups go to a review queue, never straight onto the page. */
export async function POST(req: Request) {
  const form = await req.formData();
  const slug = String(form.get("artist") ?? "").slice(0, 200);
  const back = `/artists/${encodeURIComponent(slug)}`;
  if (String(form.get("website") ?? "")) return new Response(null, { status: 303, headers: { Location: `${back}#lineup-sent` } }); // bot trap
  const lineup = String(form.get("lineup") ?? "").trim().slice(0, 1500);
  const relation = String(form.get("relation") ?? "");
  const contact = String(form.get("contact") ?? "").trim().slice(0, 200) || null;
  const artist = await one<{ id: number }>("SELECT id FROM artists WHERE slug = $1", [slug]);
  if (artist && lineup.length >= 3 && ["member", "manager", "fan"].includes(relation)) {
    const recent = await one<{ n: number }>(`SELECT count(*)::int AS n FROM lineup_submissions
      WHERE artist_id = $1 AND created_at > now() - interval '1 hour'`, [artist.id]);
    if ((recent?.n ?? 0) < 5) {
      await query("INSERT INTO lineup_submissions (artist_id, lineup, relation, contact) VALUES ($1, $2, $3, $4)",
        [artist.id, lineup, relation, contact]);
    }
  }
  return new Response(null, { status: 303, headers: { Location: `${back}#lineup-sent` } });
}
