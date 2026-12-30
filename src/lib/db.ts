import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<LocalDb>;
  dbMigrated?: Promise<void>;
};

type LocalDb = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (text: string) => Promise<unknown>;
  transaction: <T>(fn: (tx: { exec: (text: string) => Promise<unknown>; query: (text: string, params?: unknown[]) => Promise<unknown> }) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

function firstEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim() ?? "";
    if (value !== "") return value;
  }
  return "";
}

export function databaseUrl(): string {
  return firstEnv("DATABASE_URL", "POSTGRES_URL");
}

function migrationUrl(): string {
  return firstEnv("DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_URL");
}

function building(): boolean {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

function hostedRuntime(): boolean {
  if (building()) return false;
  return (
    process.env.NODE_ENV === "production" ||
    (process.env.VERCEL?.trim() ?? "") !== "" ||
    (process.env.CURSOR_APP_ID?.trim() ?? "") !== ""
  );
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const url = databaseUrl();
  if (url !== "") {
    await ensurePostgresMigrated();
    cache.dbPool ??= new pg.Pool({ connectionString: url, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  if (hostedRuntime()) {
    throw new Error("DATABASE_URL is not set");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return (await (await cache.dbLocal).query<T>(text, params)).rows;
}

async function migrationFiles(): Promise<{ file: string; sql: string }[]> {
  const dirs = [path.join(process.cwd(), "migrations"), path.join(process.cwd(), "..", "migrations")];
  for (const dir of dirs) {
    const files = (await readdir(dir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    if (files.length === 0) continue;
    return Promise.all(files.map(async (file) => ({ file, sql: await readFile(path.join(dir, file), "utf8") })));
  }
  return [];
}

async function ensurePostgresMigrated(): Promise<void> {
  cache.dbMigrated ??= migratePostgres().catch((error: unknown) => {
    cache.dbMigrated = undefined;
    throw error;
  });
  await cache.dbMigrated;
}

async function migratePostgres(): Promise<void> {
  const files = await migrationFiles();
  if (files.length === 0) return;
  const client = new pg.Client({ connectionString: migrationUrl() });
  await client.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set((await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name));
    for (const file of files.filter((item) => !done.has(item.file))) {
      await client.query("begin");
      try {
        await client.query(file.sql);
        await client.query("insert into schema_migrations (name) values ($1)", [file.file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

async function startLocal(): Promise<LocalDb> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
    );
    const files = await migrationFiles();
    for (const file of files.filter((item) => !done.has(item.file))) {
      await db.transaction(async (tx) => {
        await tx.exec(file.sql);
        await tx.query("insert into schema_migrations (name) values ($1)", [file.file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
