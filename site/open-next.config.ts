import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import doShardedTagCache from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";

// Cloudflare Workers build (Workers Builds: root directory "site"). Ignored by Vercel and Docker.
//
// R2 mode: rendered pages are kept in the R2 bucket "tourdates-cache" and refreshed in the
// background once they are a day old (export const revalidate = 86400), so "upcoming" lists
// move on by themselves. The Durable Object queue runs those refreshes, and the tag cache lets
// POST /api/revalidate (sent by the crawl when REVALIDATE_SECRET is set) refresh pages at once.
//
// Fallback if R2 is ever unavailable ("static mode": pages frozen until the next deploy):
//   incrementalCache: staticAssetsIncrementalCache (…/overrides/incremental-cache/static-assets-incremental-cache)
//   queue: memoryQueue (…/overrides/queue/memory-queue), no tagCache,
// and remove r2_buckets, durable_objects and migrations from wrangler.jsonc.
//
// CPU: the free plan allows ~10 ms per request, and starting the Next.js server costs more
// than that. Cache interception answers a cached page straight from the cache without loading
// the Next.js server at all, and the regional cache keeps hot pages in the data centre's
// Cache API so most hits skip the R2 round trip too.
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: "long-lived" }),
  queue: doQueue,
  tagCache: doShardedTagCache({ baseShardSize: 12 }),
  enableCacheInterception: true,
});
