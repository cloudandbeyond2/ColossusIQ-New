import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import type { DbInfo } from "./types";

export function connectionUrl(d: DbInfo): string {
  const q = d.ssl === "disable" ? "sslmode=disable" : d.ssl === "require" ? "sslmode=require&sslaccept=accept_invalid_certs" : "sslmode=require&sslaccept=strict";
  return `postgresql://${encodeURIComponent(d.user)}:${encodeURIComponent(d.password)}@${d.host}:${d.port}/${encodeURIComponent(d.database)}?${q}&connection_limit=10&connect_timeout=15`;
}

const sslOption = (d: DbInfo) => (d.ssl === "disable" ? false : d.ssl === "require" ? { rejectUnauthorized: false } : { rejectUnauthorized: true });

export function newClient(d: DbInfo, database = d.database): Client {
  return new Client({ host: d.host, port: d.port, user: d.user, password: d.password, database, ssl: sslOption(d), connectionTimeoutMillis: 10_000, statement_timeout: 0, query_timeout: 0 });
}

export function friendlyDbError(e: unknown): string {
  const err = e as { code?: string; message?: string };
  switch (err.code) {
    case "ECONNREFUSED":
      return "Connection refused. Check the host and port, and that PostgreSQL is running and accepts connections from this server.";
    case "ENOTFOUND":
      return "The host name was not found. Check the spelling, or use the IP address.";
    case "ETIMEDOUT":
    case "ECONNRESET":
      return "The connection timed out. A firewall or the database's allow-list (IP restrictions) is probably blocking this server.";
    case "28P01":
      return "The user name or password was rejected.";
    case "28000":
      return "The server refused this user (check pg_hba.conf or the cloud allow-list, and whether SSL is required).";
    case "3D000":
      return "That database does not exist. Tick \"Create the database if it is missing\" or create it first.";
    default:
      break;
  }
  const m = err.message ?? "Connection failed.";
  if (/self[- ]signed|certificate/i.test(m)) return "The server's SSL certificate is not trusted. Choose \"Require SSL (don't verify)\" or install the CA certificate.";
  if (/SSL|TLS/i.test(m)) return `SSL problem: ${m} Try a different SSL mode.`;
  return m;
}

export interface DbTestResult {
  ok: boolean;
  error?: string;
  version?: string;
  databaseExists?: boolean;
  empty?: boolean;
  alreadyInstalled?: boolean;
  warnings: string[];
}

/** Connects, and reports what the installer needs to know. Never writes. */
export async function testConnection(d: DbInfo): Promise<DbTestResult> {
  const warnings: string[] = [];
  let c = newClient(d);
  let exists = true;
  try {
    await c.connect();
  } catch (e) {
    if ((e as { code?: string }).code !== "3D000") return { ok: false, error: friendlyDbError(e), warnings };
    exists = false;
    if (!d.createDatabase) return { ok: false, error: friendlyDbError(e), databaseExists: false, warnings };
    c = newClient(d, "postgres");
    try {
      await c.connect();
    } catch (e2) {
      return { ok: false, error: friendlyDbError(e2), databaseExists: false, warnings };
    }
  }
  try {
    const v = await c.query("show server_version_num");
    const num = Number(v.rows[0]?.server_version_num ?? 0);
    const human = (await c.query("show server_version")).rows[0]?.server_version as string;
    if (num < 150000) return { ok: false, error: `PostgreSQL ${human} is too old. ColossusIQ needs 15 or newer.`, version: human, warnings };
    const role = (await c.query("select rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user")).rows[0] as { rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean } | undefined;
    if (!exists && !role?.rolsuper && !role?.rolcreatedb) return { ok: false, error: "This user may not create databases. Create the database first, or use a user with CREATEDB.", version: human, warnings };
    let empty = true;
    let alreadyInstalled = false;
    if (exists) {
      const t = await c.query("select to_regclass('public.colleges') as colleges, to_regclass('public._prisma_migrations') as mig, (select count(*) from pg_tables where schemaname = 'public') as n");
      const row = t.rows[0] as { colleges: string | null; mig: string | null; n: string };
      const enc = (await c.query("select pg_encoding_to_char(encoding) as e from pg_database where datname = current_database()")).rows[0]?.e as string;
      if (enc !== "UTF8") return { ok: false, error: `This database uses the ${enc} encoding. ColossusIQ needs UTF8: create the database with ENCODING 'UTF8' (or let setup create it).`, version: human, warnings };
      alreadyInstalled = !!row.colleges;
      empty = Number(row.n) === 0;
      if (!empty && !alreadyInstalled && !row.mig) warnings.push("This database already contains other tables. Use an empty database for ColossusIQ.");
      if (alreadyInstalled) warnings.push("A ColossusIQ database was found here. Setup will update its structure and keep the existing data.");
      const ext = await c.query("select name from pg_available_extensions where name in ('pgcrypto','citext')");
      if (ext.rowCount !== 2) warnings.push("The PostgreSQL extensions pgcrypto and citext are not available on this server. Ask your provider to enable them.");
    }
    if (role && !role.rolsuper && !role.rolcreaterole) warnings.push("This user cannot create roles. If setup fails at the first migration, run it once with an administrator user.");
    return { ok: true, version: human, databaseExists: exists, empty, alreadyInstalled, warnings };
  } catch (e) {
    return { ok: false, error: friendlyDbError(e), warnings };
  } finally {
    await c.end().catch(() => undefined);
  }
}

export async function ensureDatabase(d: DbInfo, log: (m: string) => void): Promise<void> {
  const probe = newClient(d);
  try {
    await probe.connect();
    await probe.end();
    return;
  } catch (e) {
    await probe.end().catch(() => undefined);
    if ((e as { code?: string }).code !== "3D000") throw e;
  }
  if (!d.createDatabase) throw new Error("The database does not exist.");
  const admin = newClient(d, "postgres");
  await admin.connect();
  try {
    log(`Creating database "${d.database}"…`);
    const name = `"${d.database.replace(/"/g, '""')}"`;
    try {
      // template0 lets us choose UTF8 even when the server's default template uses another encoding (common on Windows).
      await admin.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8'`);
    } catch (e) {
      if (!/locale|collat|ctype/i.test((e as Error).message)) throw e;
      await admin.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
    }
  } finally {
    await admin.end();
  }
}

/** Applies prisma/migrations/*​/migration.sql in order and records them exactly as `prisma migrate deploy` would. */
export async function applyMigrations(c: Client, dir: string, log: (m: string) => void): Promise<number> {
  await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    id VARCHAR(36) PRIMARY KEY NOT NULL, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ, migration_name VARCHAR(255) NOT NULL,
    logs TEXT, rolled_back_at TIMESTAMPTZ, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)`);
  const done = new Set((await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`)).rows.map((r) => r.migration_name as string));
  const names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(path.join(dir, e.name, "migration.sql"))).map((e) => e.name).sort();
  let applied = 0;
  for (const name of names) {
    if (done.has(name)) continue;
    const sql = readFileSync(path.join(dir, name, "migration.sql"), "utf8");
    log(`Applying ${name}…`);
    const id = randomUUID();
    try {
      await c.query(sql);
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      throw new Error(`Migration ${name} failed: ${(e as Error).message}`);
    }
    await c.query(`INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, applied_steps_count) VALUES ($1, $2, now(), $3, 1)`, [id, createHash("sha256").update(sql).digest("hex"), name]);
    applied++;
  }
  return applied;
}
