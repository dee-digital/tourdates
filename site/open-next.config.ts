import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Cloudflare Workers build (Workers Builds: root directory "site"). Ignored by Vercel and Docker.
//
// Static mode, no storage needed: pages are rendered from the database at build time and served
// as they are until the next deploy. Redeploy after each weekly crawl to publish new gigs.
// Search, calendar files and share images still read the database live.
//
// To get hourly refresh and /api/revalidate, create an R2 bucket "tourdates-cache" and switch to:
//   incrementalCache: r2IncrementalCache   (…/overrides/incremental-cache/r2-incremental-cache)
//   queue: doQueue                         (…/overrides/queue/do-queue)
//   tagCache: doShardedTagCache({ baseShardSize: 12 })  (…/overrides/tag-cache/do-sharded-tag-cache)
// plus the matching bindings in wrangler.jsonc (see the comment there).
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  queue: memoryQueue,
});
