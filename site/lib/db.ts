import { Pool, types } from "pg";

// Keep DATE, TIME and NUMERIC as plain values: a gig on 11 Dec must never
// shift to 10 Dec because the server runs in UTC.
types.setTypeParser(1082, (v) => v); // date -> "2026-12-11"
types.setTypeParser(1083, (v) => v); // time -> "19:30:00"
types.setTypeParser(1184, (v) => v); // timestamptz as text
types.setTypeParser(1114, (v) => v); // timestamp as text
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // numeric
types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint counts

const globalForPg = globalThis as unknown as { pgPool?: Pool };

function pool(): Pool {
  if (!globalForPg.pgPool) {
    globalForPg.pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalForPg.pgPool;
}

const buildingWithoutDb =
  process.env.NEXT_PHASE === "phase-production-build" && !process.env.DATABASE_URL;

export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  // A build without a database still succeeds; pages fill in on first request
  // or when the pipeline calls /api/revalidate.
  if (buildingWithoutDb) return [];
  const res = await pool().query(sql, params);
  return res.rows as T[];
}

export async function one<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}
