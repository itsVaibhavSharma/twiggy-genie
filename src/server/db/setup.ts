import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { z } from 'zod';
import { ALLERGENS, CITY_NAMES, CUISINES } from '@/lib/domain';
import { env } from '@/server/core/env';
import { filterUntrustedText } from '@/server/safety/injection';
import type { Database } from './client';
import * as schema from './schema';

const restaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.enum(CITY_NAMES),
  cuisine: z.enum(CUISINES),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const dishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string(),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

async function readDataset<T extends z.ZodType>(file: string, item: T): Promise<z.output<T>[]> {
  const text = await readFile(path.join(process.cwd(), 'data', file), 'utf8');
  return z.array(item).parse(JSON.parse(text));
}

const BATCH = 500;

/** Safe to run on every deploy: rows are upserted by their dataset id, so carts and orders survive. */
export async function seed(
  database: Database,
): Promise<{ restaurants: number; dishes: number; flagged: number }> {
  const [restaurantInput, dishInput] = await Promise.all([
    readDataset('restaurants.json', restaurantSchema),
    readDataset('dishes.json', dishSchema),
  ]);

  const restaurantRows = restaurantInput.map((r) => {
    const description = filterUntrustedText(r.description);
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      descriptionRaw: r.description,
      description: description.text,
      descriptionFlagged: description.flagged,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });
  const dishRows = dishInput.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));

  const excluded = (column: string) => sql.raw(`excluded.${column}`);
  await database.transaction(async (tx) => {
    await tx
      .insert(schema.restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({
        target: schema.restaurants.id,
        set: {
          name: excluded('name'),
          city: excluded('city'),
          cuisine: excluded('cuisine'),
          descriptionRaw: excluded('description_raw'),
          description: excluded('description'),
          descriptionFlagged: excluded('description_flagged'),
          lat: excluded('lat'),
          lng: excluded('lng'),
          rating: excluded('rating'),
          openHours: excluded('open_hours'),
          isOpen: excluded('is_open'),
          priceBand: excluded('price_band'),
        },
      });
    for (let i = 0; i < dishRows.length; i += BATCH) {
      await tx
        .insert(schema.dishes)
        .values(dishRows.slice(i, i + BATCH))
        .onConflictDoUpdate({
          target: schema.dishes.id,
          set: {
            restaurantId: excluded('restaurant_id'),
            name: excluded('name'),
            vegType: excluded('veg_type'),
            jainFriendly: excluded('jain_friendly'),
            spiceLevel: excluded('spice_level'),
            allergens: excluded('allergens'),
            price: excluded('price'),
            prepMinutes: excluded('prep_minutes'),
            rating: excluded('rating'),
          },
        });
    }
  });

  return {
    restaurants: restaurantRows.length,
    dishes: dishRows.length,
    flagged: restaurantRows.filter((r) => r.descriptionFlagged).length,
  };
}

async function main() {
  const client = postgres(env().DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const database = drizzle(client, { schema });
    await migrate(database, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
    const result = await seed(database);
    console.log(
      `Database ready: ${result.restaurants} restaurants, ${result.dishes} dishes, ${result.flagged} descriptions had instructions removed.`,
    );
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.endsWith('setup.ts') || process.argv[1]?.endsWith('setup.mjs')) {
  await main();
}
