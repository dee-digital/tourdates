import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";

/** Called by the pipeline after each run with the pages whose data changed. */
export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { paths?: unknown };
  const paths = Array.isArray(body.paths) ? body.paths.filter((p): p is string => typeof p === "string" && p.startsWith("/")) : [];
  for (const p of paths.slice(0, 500)) revalidatePath(p);
  revalidatePath("/llms.txt");
  return Response.json({ revalidated: paths.length });
}
