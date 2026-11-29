import { one, query } from "@/lib/db";

/** "Something wrong with this listing?" The pipeline rechecks the gig's sources on its next run. */
export async function POST(req: Request) {
  const form = await req.formData();
  const slug = String(form.get("gig") ?? "").slice(0, 200);
  const message = String(form.get("message") ?? "").trim().slice(0, 500);
  const gig = await one<{ id: number }>("SELECT id FROM events WHERE slug = $1", [slug]);
  if (gig) {
    const recent = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM reports WHERE event_id = $1 AND created_at > now() - interval '1 hour'", [gig.id]);
    if ((recent?.n ?? 0) < 5) {
      await query("INSERT INTO reports (event_id, message) VALUES ($1, $2)", [gig.id, message || null]);
    }
  }
  return new Response(null, { status: 303, headers: { Location: `/gigs/${encodeURIComponent(slug)}?reported=1` } });
}
