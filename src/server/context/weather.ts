import { z } from 'zod';
import { type City, cityCentre } from '@/lib/domain';
import { logger } from '@/server/core/logger';

export interface Weather {
  temperature: number;
  raining: boolean;
}

const schema = z.object({ current: z.object({ temperature_2m: z.number(), precipitation: z.number() }) });
const FRESH_MS = 30 * 60_000;
const RETRY_MS = 5 * 60_000;
const cache = new Map<City, { value: Weather | null; expiresAt: number }>();

/**
 * Current weather from Open-Meteo, which needs no key. Only the city's public centre is sent, never the
 * user's address. Suggestions are a nicety, so any failure means "unknown" and nothing waits for long.
 */
export async function currentWeather(city: City): Promise<Weather | null> {
  const cached = cache.get(city);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const { lat, lng } = cityCentre(city);
  let value: Weather | null = null;
  try {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`,
      { signal: AbortSignal.timeout(2000) },
    );
    const { current } = schema.parse(await response.json());
    value = { temperature: Math.round(current.temperature_2m), raining: current.precipitation > 0 };
  } catch (error) {
    logger.warn({ err: error, city }, 'weather unavailable');
  }
  cache.set(city, { value, expiresAt: Date.now() + (value ? FRESH_MS : RETRY_MS) });
  return value;
}
