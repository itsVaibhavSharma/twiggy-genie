import { CITY_NAMES, type City } from '@/lib/domain';

export interface Point {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
/** Streets are not straight lines. 1.3 is the usual urban detour factor. */
const ROAD_FACTOR = 1.3;
const RIDER_SPEED_KMH = 25;

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Rounded up: a promise to the customer should not be optimistic. */
export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / RIDER_SPEED_KMH) * 60);
}

const CITY_ALIASES: Record<string, City> = {
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  bombay: 'Mumbai',
  'new delhi': 'Delhi',
  ncr: 'Delhi',
  hyd: 'Hyderabad',
  madras: 'Chennai',
  poona: 'Pune',
};

export function parseCity(value: string): City | undefined {
  const key = value.trim().toLowerCase();
  return CITY_NAMES.find((city) => city.toLowerCase() === key) ?? CITY_ALIASES[key];
}
