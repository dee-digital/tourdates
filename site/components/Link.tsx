import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * The site's internal link: Next's <Link> with prefetching off by default.
 *
 * Next prefetches every link as it scrolls into view. On pages like /gigs (170+ links)
 * one visit fired well over 100 background requests, and each one counts against the
 * Cloudflare Workers daily request allowance. Pages are cached and fast to load, so
 * fetching on click costs visitors next to nothing. Pass prefetch={true} to opt a link back in.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
