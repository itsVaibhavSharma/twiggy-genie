import { z } from 'zod';
import { CITIES, CITY_NAMES, type City, DIETS } from '@/lib/domain';
import { distanceKm } from '@/server/commerce/geo';
import type { ProfileInput } from '@/server/commerce/profile';
import { normaliseAllergens } from '@/server/safety/policy';

/** Farther than this from every known area and the pin is not in the chosen city. */
const CITY_RADIUS_KM = 40;

export const profileSchema = z
  .object({
    diet: z.enum(DIETS),
    allergens: z.array(z.string().trim().max(40)).max(20).transform(normaliseAllergens),
    defaultBudget: z.number().int().min(50, 'A budget should be at least ₹50.').max(100_000).nullable(),
    city: z.enum(CITY_NAMES),
    addressLine: z.string().trim().min(3, 'Please enter a delivery address.').max(200),
    lat: z.number(),
    lng: z.number(),
  })
  .refine(
    ({ city, lat, lng }) =>
      CITIES[city as City].some((area) => distanceKm(area, { lat, lng }) <= CITY_RADIUS_KM),
    { message: 'That location is outside the chosen city.', path: ['city'] },
  ) satisfies z.ZodType<ProfileInput>;

export const nameSchema = z.string().trim().min(1, 'Please enter your name.').max(60);
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters for the password.')
  .max(200, 'That password is too long.');
export const emailSchema = z.email('Please enter a valid email address.').max(254);
