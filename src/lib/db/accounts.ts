import "server-only";
import { Pool } from "pg";
import type { SessionUser } from "../auth/session";
import type { CloudPortfolio } from "../sync/payload";

/**
 * Postgres access for accounts + synced portfolios. Two tables, created on
 * first use. A portfolio is ONE row per user (the trade ledger + option marks
 * as JSON) with a version number for optimistic concurrency: a write must name
 * the version it was based on, or it's rejected as a conflict.
 */
let pool: Pool | null = null;
let schemaReady: Promise<void> | null = null;

function getPool(databaseUrl: string): Pool {
  if (!pool) {
    const needsSsl = /sslmode=require/.test(databaseUrl) || /\.proxy\.rlwy\.net/.test(databaseUrl);
    pool = new Pool({
      connectionString: databaseUrl,
      max: 5,
      idleTimeoutMillis: 30_000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

async function db(databaseUrl: string): Promise<Pool> {
  const p = getPool(databaseUrl);
  if (!schemaReady) {
    schemaReady = p
      .query(
        `CREATE TABLE IF NOT EXISTS perch_users (
           id text PRIMARY KEY,
           email text NOT NULL,
           name text NOT NULL DEFAULT '',
           created_at timestamptz NOT NULL DEFAULT now(),
           last_login_at timestamptz NOT NULL DEFAULT now()
         );
         CREATE TABLE IF NOT EXISTS perch_portfolios (
           user_id text PRIMARY KEY REFERENCES perch_users(id) ON DELETE CASCADE,
           data jsonb NOT NULL,
           version integer NOT NULL,
           updated_at timestamptz NOT NULL DEFAULT now()
         );`,
      )
      .then(() => undefined)
      .catch((e) => {
        schemaReady = null; // retry next time
        throw e;
      });
  }
  await schemaReady;
  return p;
}

export async function upsertUser(databaseUrl: string, u: SessionUser): Promise<void> {
  const p = await db(databaseUrl);
  await p.query(
    `INSERT INTO perch_users (id, email, name) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, last_login_at = now()`,
    [u.id, u.email, u.name],
  );
}

export async function userExists(databaseUrl: string, id: string): Promise<boolean> {
  const p = await db(databaseUrl);
  const r = await p.query(`SELECT 1 FROM perch_users WHERE id = $1`, [id]);
  return (r.rowCount ?? 0) > 0;
}

export interface StoredPortfolio {
  data: CloudPortfolio;
  version: number;
  updatedAt: string;
}

export async function getPortfolio(databaseUrl: string, userId: string): Promise<StoredPortfolio | null> {
  const p = await db(databaseUrl);
  const r = await p.query(`SELECT data, version, updated_at FROM perch_portfolios WHERE user_id = $1`, [userId]);
  if (!r.rows[0]) return null;
  const row = r.rows[0] as { data: CloudPortfolio; version: number; updated_at: Date };
  return { data: row.data, version: row.version, updatedAt: row.updated_at.toISOString() };
}

export type PutResult = { ok: true; version: number; updatedAt: string } | { ok: false; current: StoredPortfolio | null };

/** Write if (and only if) the stored version still equals `baseVersion` (0 = "no row yet"). */
export async function putPortfolio(databaseUrl: string, userId: string, data: CloudPortfolio, baseVersion: number): Promise<PutResult> {
  const p = await db(databaseUrl);
  const json = JSON.stringify(data);
  const r =
    baseVersion === 0
      ? await p.query(
          `INSERT INTO perch_portfolios (user_id, data, version) VALUES ($1, $2::jsonb, 1)
           ON CONFLICT (user_id) DO NOTHING RETURNING version, updated_at`,
          [userId, json],
        )
      : await p.query(
          `UPDATE perch_portfolios SET data = $2::jsonb, version = version + 1, updated_at = now()
           WHERE user_id = $1 AND version = $3 RETURNING version, updated_at`,
          [userId, json, baseVersion],
        );
  const row = r.rows[0] as { version: number; updated_at: Date } | undefined;
  if (row) return { ok: true, version: row.version, updatedAt: row.updated_at.toISOString() };
  return { ok: false, current: await getPortfolio(databaseUrl, userId) };
}

/** Delete the account and (via cascade) its saved portfolio. */
export async function deleteUser(databaseUrl: string, userId: string): Promise<void> {
  const p = await db(databaseUrl);
  await p.query(`DELETE FROM perch_users WHERE id = $1`, [userId]);
}
