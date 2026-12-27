import { eq } from 'drizzle-orm';
import { type City, cityCentre, type Diet } from '@/lib/domain';
import { AppError } from '@/server/core/errors';
import { db, type Executor } from '@/server/db/client';
import { carts, profiles } from '@/server/db/schema';
import { strictestDiet } from '@/server/safety/policy';
import type { Shopper } from './catalog';

export type Profile = typeof profiles.$inferSelect;

export interface ProfileInput {
  diet: Diet;
  /** Canonical names, see `normaliseAllergens`. */
  allergens: string[];
  defaultBudget: number | null;
  city: City;
  addressLine: string;
  lat: number;
  lng: number;
}

/** For callers who only told us a city: deliver to its centre, and say so in the address. */
export function defaultAddress(city: City): Pick<ProfileInput, 'addressLine' | 'lat' | 'lng'> {
  const centre = cityCentre(city);
  return { addressLine: `${centre.name}, ${city}`, lat: centre.lat, lng: centre.lng };
}

export async function getProfile(userId: string, executor: Executor = db()): Promise<Profile> {
  const [profile] = await executor.select().from(profiles).where(eq(profiles.userId, userId));
  if (!profile) throw new AppError('UNAUTHENTICATED', 'This account no longer exists. Please sign in again.');
  return profile;
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<Profile> {
  const [profile] = await db()
    .update(profiles)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(profiles.userId, userId))
    .returning();
  if (!profile) throw new AppError('UNAUTHENTICATED', 'This account no longer exists. Please sign in again.');
  return profile;
}

export interface Restrictions {
  allergens?: readonly string[];
  diet?: Diet | null;
}

/** Profile plus any extra restrictions. Restrictions only ever accumulate. */
export function shopperFrom(profile: Profile, ...extra: Restrictions[]): Shopper {
  return {
    diet: extra.reduce<Diet>((diet, item) => strictestDiet(diet, item.diet), profile.diet),
    allergens: [...new Set([...profile.allergens, ...extra.flatMap((item) => item.allergens ?? [])])],
    city: profile.city,
    location: { lat: profile.lat, lng: profile.lng },
  };
}

/** The person as the current order sees them: profile, what the cart remembers, what this call adds. */
export async function getShopper(userId: string, extra: Restrictions = {}) {
  const [profile, [cart]] = await Promise.all([
    getProfile(userId),
    db()
      .select({ allergens: carts.extraAllergens, diet: carts.extraDiet })
      .from(carts)
      .where(eq(carts.userId, userId)),
  ]);
  return { profile, shopper: shopperFrom(profile, cart ?? {}, extra) };
}
