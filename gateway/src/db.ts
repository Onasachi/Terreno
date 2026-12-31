import pg from "pg";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// BIGINT columns come back as strings by default. Kobo values fit a JS safe
// integer by a very wide margin (9e15 kobo is 90 trillion naira), so parse them.
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`bigint out of safe range: ${v}`);
  return n;
});

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createDb(url: string): Db {
  return new pg.Pool({ connectionString: url, max: 20 });
}

export async function migrate(db: Db): Promise<void> {
  const sql = readFileSync(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
  // An advisory lock keeps two processes from running the DDL at the same time.
  const c = await db.connect();
  try {
    await c.query("SELECT pg_advisory_lock(727001)");
    await c.query(sql);
  } finally {
    await c.query("SELECT pg_advisory_unlock(727001)").catch(() => {});
    c.release();
  }
}

export async function withTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
