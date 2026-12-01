import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import doShardedTagCache from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";

// Cloudflare Workers build (Workers Builds: root directory "site"). Ignored by Vercel and Docker.
//
// R2 mode: rendered pages are kept in the R2 bucket "tourdates-cache" and refreshed in the
// background once they are an hour old (export const revalidate = 3600), so "upcoming" lists
// move on by themselves. The Durable Object queue runs those refreshes, and the tag cache lets
// POST /api/revalidate (sent by the crawl when REVALIDATE_SECRET is set) refresh pages at once.
//
// Fallback if R2 is ever unavailable ("static mode": pages frozen until the next deploy):
//   incrementalCache: staticAssetsIncrementalCache (…/overrides/incremental-cache/static-assets-incremental-cache)
//   queue: memoryQueue (…/overrides/queue/memory-queue), no tagCache,
// and remove r2_buckets, durable_objects and migrations from wrangler.jsonc.
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: doQueue,
  tagCache: doShardedTagCache({ baseShardSize: 12 }),
});
