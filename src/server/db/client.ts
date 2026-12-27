import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '@/server/core/env';
import * as schema from './schema';

/** Driver-agnostic, so tests can run the same code on in-process Postgres. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Accepts the pool or an open transaction. */
export type Executor = Database | Transaction;

const globalStore = globalThis as typeof globalThis & { __twiggyDb?: Database };

/** Kept on globalThis so dev-server reloads and separate route bundles share one pool. */
export function db(): Database {
  globalStore.__twiggyDb ??= drizzle(
    postgres(env().DATABASE_URL, { max: 20, idle_timeout: 30, connect_timeout: 10 }),
    { schema },
  );
  return globalStore.__twiggyDb;
}

export function setDatabase(database: Database): void {
  globalStore.__twiggyDb = database;
}

export { schema };
