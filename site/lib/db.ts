import { Client, Pool, types } from "pg";

// Keep DATE, TIME and NUMERIC as plain values: a gig on 11 Dec must never
// shift to 10 Dec because the server runs in UTC.
types.setTypeParser(1082, (v) => v); // date -> "2026-12-11"
types.setTypeParser(1083, (v) => v); // time -> "19:30:00"
types.setTypeParser(1184, (v) => v); // timestamptz as text
types.setTypeParser(1114, (v) => v); // timestamp as text
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // numeric
types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint counts

const globalForPg = globalThis as unknown as { pgPool?: Pool };

// A hosted database (Neon) can drop a connection at any time. Without these limits a
// query on a dead connection hangs until the build's 60-second page timeout and the
// whole build fails; with them it errors quickly and is retried on a fresh connection.
const QUERY_TIMEOUT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 15_000;

function pool(): Pool {
  if (!globalForPg.pgPool) {
    const p = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
      idleTimeoutMillis: 10_000, // let go of idle connections before the server does
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
      keepAlive: true,
    });
    // An idle connection dropped by the server must not crash the process.
    p.on("error", (err) => console.warn("[db] idle connection dropped:", err.message));
    globalForPg.pgPool = p;
  }
  return globalForPg.pgPool;
}

/** Errors that mean "the connection went away", where running the query again is safe (reads only). */
function isTransient(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  if (e?.code && ["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "57P01", "57P03", "08006", "08003"].includes(e.code)) return true;
  return /Connection terminated|timeout|socket hang up|Client has encountered a connection error/i.test(e?.message ?? "");
}

const buildingWithoutDb =
  process.env.NEXT_PHASE === "phase-production-build" && !process.env.DATABASE_URL;

// Cloudflare Workers can't reuse a connection across requests (the next request
// fails), so there each query gets its own short-lived connection. Vercel, Docker
// and local dev keep the shared pool.
const onWorkers =
  typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

async function workersQuery(sql: string, params: unknown[]) {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
  });
  // On Workers the socket reports "This socket has been closed" after client.end(). With no
  // listener that surfaces as an unhandledRejection in the logs; real query errors still throw below.
  client.on("error", () => {});
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  // A build without a database still succeeds; pages fill in on first request
  // or when the pipeline calls /api/revalidate.
  if (buildingWithoutDb) return [];
  const run = () => (onWorkers ? workersQuery(sql, params) : pool().query(sql, params));
  // A read that lost its connection is safe to run again; a write (the visitor report
  // form) is not, since it may have been saved before the connection dropped.
  const isRead = /^\s*(SELECT|WITH)\b/i.test(sql);
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await run();
      return res.rows as T[];
    } catch (err) {
      if (!isRead || attempt >= 3 || !isTransient(err)) throw err;
      console.warn(`[db] ${(err as Error).message}; retrying (${attempt}/2)`);
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

export async function one<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}
