import type { Instrumentation } from "next";

export function register() {}

/**
 * Logs server errors with their full detail as one line. The Cloudflare logs showed the
 * background page refreshes failing with an empty message and only Next's internal stack,
 * so this records the name, message, digest, cause and the first stack frames, plus which
 * request and route it was.
 */
export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
  const e = err as { name?: string; message?: string; digest?: string; cause?: unknown; stack?: string; code?: string };
  const cause = e?.cause as { name?: string; message?: string; code?: string } | undefined;
  console.error(
    "[request-error]",
    JSON.stringify({
      method: request.method,
      path: request.path,
      isrRefresh: request.headers["x-isr"] === "1",
      route: context.routePath,
      routeType: context.routeType,
      revalidateReason: context.revalidateReason,
      name: e?.name,
      constructor: (err as object)?.constructor?.name,
      message: e?.message,
      code: e?.code,
      digest: e?.digest,
      cause: cause ? { name: cause.name, message: cause.message, code: cause.code } : undefined,
      stack: e?.stack?.split("\n").slice(0, 8).join(" | "),
      asString: String(err),
    }),
  );
};
