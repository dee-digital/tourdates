import { Client, Pool, types } from "pg";
import { neon, types as neonTypes } from "@neondatabase/serverless";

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

// A Worker request may hold at most 6 connections open at once (Cloudflare's limit), and the
// page cache and queue use some of them. A page like the home page fires ~10 queries at once,
// so without a cap some are starved and the page fails, most often while Neon is waking up.
// Queries beyond the cap wait their turn instead.
const MAX_WORKER_CONNECTIONS = 4;
let openConnections = 0;
const waiting: (() => void)[] = [];

async function withConnectionSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (openConnections >= MAX_WORKER_CONNECTIONS) await new Promise<void>((r) => waiting.push(r));
  openConnections++;
  try {
    return await fn();
  } finally {
    openConnections--;
    waiting.shift()?.();
  }
}

// On Workers the free plan allows 10 ms of CPU per request. Opening a TCP + TLS + SCRAM
// connection for every query (an artist page used to do ~20) burns that on its own, so for a
// Neon database queries go over Neon's HTTP endpoint instead: one fetch each, no handshake,
// no connection limit to queue on. Anything else keeps the per-query pg connection below.
const useNeonHttp = onWorkers && /neon\.tech/.test(process.env.DATABASE_URL ?? "");

// Same value shapes as the pg parsers registered at the top of this file.
const neonParsers: Record<number, (v: string) => unknown> = {
  1082: (v) => v,
  1083: (v) => v,
  1184: (v) => v,
  1114: (v) => v,
  1700: (v) => parseFloat(v),
  20: (v) => parseInt(v, 10),
};
const neonTypesConfig = {
  getTypeParser: (oid: number, format?: unknown) =>
    neonParsers[oid] ?? (neonTypes.getTypeParser as (o: number, f?: unknown) => (v: string) => unknown)(oid, format),
};

let neonSql: ReturnType<typeof neon> | undefined;

async function neonHttpQuery(sql: string, params: unknown[]) {
  neonSql ??= neon(process.env.DATABASE_URL!);
  const rows = await neonSql.query(sql, params as unknown[], { types: neonTypesConfig as never });
  return { rows: rows as unknown[] };
}

async function workersQuery(sql: string, params: unknown[]) {
  if (useNeonHttp) return neonHttpQuery(sql, params);
  return withConnectionSlot(() => workersQueryNow(sql, params));
}

async function workersQueryNow(sql: string, params: unknown[]) {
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
      // Reads get a fourth try: waking a suspended Neon database can take a moment.
      if (!isRead || attempt >= 4 || !isTransient(err)) throw err;
      console.warn(`[db] ${(err as Error).message}; retrying (${attempt}/3)`);
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

export async function one<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}
