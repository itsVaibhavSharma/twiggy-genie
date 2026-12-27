import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { City, Diet } from '@/lib/domain';
import { createUser } from '@/server/auth/users';
import { defaultAddress } from '@/server/commerce/profile';
import { type Database, setDatabase } from '@/server/db/client';
import * as schema from '@/server/db/schema';
import { seed } from '@/server/db/setup';

/** A real Postgres, in process, with the real migrations and the real dataset. */
export async function startDatabase(): Promise<{ stop: () => Promise<void> }> {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  await seed(database as unknown as Database);
  setDatabase(database as unknown as Database);
  return { stop: () => client.close() };
}

export async function makeUser(
  options: { diet?: Diet; allergens?: string[]; city?: City; budget?: number | null; name?: string } = {},
): Promise<string> {
  const { diet = 'nonveg', allergens = [], city = 'Bengaluru', budget = null, name = 'Test Eater' } = options;
  const user = await createUser({
    kind: 'eval',
    name,
    profile: { diet, allergens, defaultBudget: budget, city, ...defaultAddress(city) },
  });
  return user.id;
}

export async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) return String(error.code);
    throw error;
  }
  return 'NO_ERROR';
}
